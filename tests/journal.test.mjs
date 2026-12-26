// node --test tests/journal.test.mjs (Node 22.7+). Только искусственные данные.
import test from 'node:test';
import assert from 'node:assert/strict';
import {today} from '../js/dates.js';
import {emptyDay, ALL_TAGS, TOPICS} from '../js/schema.js';
import {sleepMinutes, SLOTS, FIELDS, asNeeded} from '../js/journal.js';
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
