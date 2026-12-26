// node --test tests/journal.test.mjs (Node 22.7+). Только искусственные данные.
import test from 'node:test';
import assert from 'node:assert/strict';
import {today} from '../js/dates.js';
import {position, stats} from '../js/cycle.js';
import {emptyDay, ALL_TAGS, TOPICS, TAG_GROUPS} from '../js/schema.js';
import {sleepMinutes, SLOTS, FIELDS, asNeeded, startSection, sectionOrder, markedSections, fillMissing} from '../js/journal.js';
import {daysCSV, parseImport} from '../js/export.js';

const row = patch => {
  const csv = daysCSV([{...emptyDay(today()), ...patch}]);
  // Фикстуры без запятых, кавычек и переносов строки.
  const [header,data] = csv.trimEnd().split('\n').map(s => s.split(','));
  assert.equal(header.length,data.length);
  assert.equal(new Set(header).size, header.length);
  return Object.fromEntries(header.map((k,i) => [k,data[i]]));
};

test('Три части дня и разные шкалы', () => {
  for (const [slot] of SLOTS) {
    assert.equal(FIELDS['mood_'+slot][1].length,3);
    assert.equal(FIELDS['energy_'+slot][1].length,5);
  }
  assert.equal(row({mood_morning:'low',mood_day:'normal',mood_evening:'high'}).mood_mean_1_3,'2.00');
  assert.equal(row({mood_score:'4',mood_day:'normal'}).mood_mean_1_3,'');
});

test('Время в кровати через полночь, без подстановки пропусков', () => {
  assert.equal(sleepMinutes('23:30','08:15'),525);
  assert.equal(sleepMinutes('00:10','07:55'),465);
  assert.equal(sleepMinutes('23:34','08:15'),521);
  assert.equal(sleepMinutes('24:00','08:15'),null);
  assert.equal(row({sleep_bedtime:'23:30'}).time_in_bed_minutes,'');
});

test('Факты и расчётные значения разделены', () => {
  const work = row({workload:'high'});
  assert.equal(work.work_location,'office');
  assert.equal(work.libido,'');
  assert.equal(work.libido_effective,'none');
  assert.equal(row({tags:['c_rabotala_iz_doma']}).work_location,'home');
  assert.equal(row({workload:'none'}).work_location,'');
  assert.equal(row({tags:['stress']}).work_location,'');
  assert.equal(row({tags:['many_meetings']}).work_location,'office');
  assert.equal(row({period:'unknown'}).libido_effective,'');
  assert.equal(row({tags:['sex']}).libido_effective,'');
  assert.equal(row({libido:'medium'}).libido_effective,'medium');
  assert.equal(row({tags:['food_alcohol']}).alcohol_amount,'unknown');
});

test('Старые сведения остаются на месте', () => {
  const old = {date:today(),mood_score:'4',sleep_duration_range:'8to9',tags:['couple_time','back_pain'],extra:'ok'};
  const {days} = parseImport(JSON.stringify({version:2,format:'tracker-backup',days:[old]}));
  assert.deepEqual(days,[old]);
  const data = row(old);
  assert.equal(data.home_together,'0');
  assert.equal(data.couple_time,'1');
  assert.equal(data.upper_back_pain,'0');
  assert.equal(data.mood_morning,'');
});

test('Теги не дублируются в тематических группах', () => {
  const ids = new Set(ALL_TAGS.map(t => t.id));
  const items = Object.values(TOPICS).flat().flatMap(([,tags])=>tags.split(' '));
  assert.equal(new Set(items).size,items.length);
  for(const id of items) assert.ok(ids.has(id) || id === 'c_trevozhnost',id);
});

test('Явный режим препарата важнее начальной настройки', () => {
  assert.equal(asNeeded({id:'iron'}),true);
  assert.equal(asNeeded({id:'iron',mode:'regular'}),false);
  assert.equal(asNeeded({id:'magne_b6'}),false);
  assert.equal(asNeeded({id:'custom',mode:'as_needed'}),true);
});

import {pendingAdditions, supplementDays} from '../js/export.js';

const item = (field,value) => ({date:today(),field,value,hint:'Тест',review:false});
const parseItems = items => parseImport(JSON.stringify({format:'tracker-additions',version:1,items})).additions;

test('Дополнения не затирают ответы и не создают даты. Повторный импорт безопасен', () => {
  const d = {...emptyDay(today()),mood_day:'low',tags:['hugs','c_trevozhnost'],note:'новая запись',extra:42};
  const items = parseItems([item('tag','hugs'),item('tag','anxiety'),item('tag','reading'),
    item('mood_day','high'),item('mood_morning','normal')]);
  const [next] = supplementDays([d],items);
  assert.equal(next.mood_day,'low');
  assert.equal(next.mood_morning,'normal');
  assert.equal(d.mood_morning,null);
  assert.deepEqual(next.tags,[...d.tags,'reading']);
  assert.equal(next.note,d.note);
  assert.equal(next.extra,42);
  assert.equal(next.history_added.length,2);
  assert.equal(pendingAdditions([next],items).length,0);
  assert.deepEqual(supplementDays([],items),[]);
  assert.deepEqual(supplementDays([next],items),[]);
});

test('Для выходного пропускаются предложения о работе', () => {
  const d = {...emptyDay(today()),workload:'none'};
  assert.deepEqual(pendingAdditions([d],[item('emotional_load','high'),item('tag','many_meetings')]),[]);
});

test('Дополнения проверяют даты, поля, значения и уникальность', () => {
  for (const invalid of [item('note','x'),item('tag','bad_tag'),item('mood_day','invalid'),
    {...item('tag','hugs'),date:'2025-02-29'},item('medications','x'),item('__proto__','x')]) {
    assert.throws(()=>parseItems([invalid]));
  }
  assert.throws(()=>parseItems([item('mood_day','low'),item('mood_day','high')]));
});

test('Время вдвоём и тревожность можно считать без двойного учёта', () => {
  const data = row({tags:['home_together','couple_time','anxiety']});
  assert.equal(data.couple_time_any,'1');
  assert.equal(data.anxiety_any,'1');
  assert.equal(row({tags:['couple_time']}).home_together,'0');
});

test('Утро до 13 часов, итоги после и при просмотре истории', () => {
  const date = '2025-01-02';
  assert.equal(startSection(date,date,12),'morning');
  assert.equal(startSection(date,date,13),'summary');
  assert.equal(startSection('2025-01-01',date,8),'summary');
});

test('Порядок вкладок учитывает старые имена, пропуски и повторы', () => {
  const order = sectionOrder([]);
  assert.deepEqual(order,['morning','summary','work','mood','rest','body','food','medications','sex','activity']);
  const custom = sectionOrder(['rest','note','energy','rest','morning','unknown']);
  assert.deepEqual(custom.slice(0,3),['rest','summary','morning']);
  assert.deepEqual(custom.slice().sort(),order.slice().sort());
});

test('Заполнение пропусков в итогах сохраняет утро и исправленные оценки', () => {
  const d = {...emptyDay(today()), mood_morning:'high', energy_morning:'very_low', energy_day:'high'};
  fillMissing(d,'mood');
  assert.deepEqual(SLOTS.map(([s]) => d['mood_'+s]),['high','normal','normal']);
  assert.equal(d.energy_evening,null);
  fillMissing(d,'energy');
  assert.deepEqual(SLOTS.map(([s]) => d['energy_'+s]),['very_low','high','normal']);
});

test('Точки разделяют утренние ответы, вечерние записи и пустые вкладки', () => {
  const marks = patch => [...markedSections({...emptyDay(today()),...patch},TAG_GROUPS,TOPICS.energy)].sort();
  assert.deepEqual(marks({}),[]);
  assert.deepEqual(marks({mood_morning:'normal',work_outlook:'interest'}),['morning']);
  assert.deepEqual(marks({tags:['dream_work','hard_waking']}),['morning']);
  assert.deepEqual(marks({tags:['mental_fatigue','home_together']}),['rest','summary']);
  assert.deepEqual(marks({note:'Текст',workload:'none',period_auto:true,period:'normal'}),['summary','work']);
  assert.deepEqual(marks({tags:['right_shoulder_pain','calm'],energy_day:'high'}),['body','mood','summary']);
});

test('В шапке видна дата следующей записи, если цикл уже завершён', () => {
  const st = stats(['2024-10-01','2024-10-30','2024-11-28','2024-12-29']
    .map(date => ({date,period:'normal'})));
  assert.equal(position('2024-09-10',st),null);
  const historical = position('2024-12-28',st);
  assert.equal(historical.recordedNext,'2024-12-29');
  assert.equal(historical.nextStart,historical.recordedNext);
  assert.equal(historical.daysToNext,1);
  assert.equal(historical.late,false);
  const current = position('2025-01-03',st);
  assert.equal(current.dayN,6);
  assert.equal(current.recordedNext,null);
  assert.equal(current.nextStart,'2025-01-27');
  assert.equal(position('2025-01-27',st).late,false);
  assert.equal(position('2025-01-28',st).late,true);
});
