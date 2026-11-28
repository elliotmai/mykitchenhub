// Backward from the serve time: what to start when, so it is all ready at once.

import { buildTimeline, durationLabel, holdMinutes, stepTask } from '../cookingTimeline';

// A bare YYYY-MM-DD is a local day; so is this: 6:30 pm on 5 December, local.
const SERVE = new Date(2026, 11, 5, 18, 30);
const minutesBefore = (date) => Math.round((SERVE - date) / 60000);

const salmon = {
  id: 'salmon',
  name: 'Seared Salmon',
  instructions: ['Pat the salmon dry and season it.', 'Sear in a hot skillet 4 minutes a side.'],
};
const potatoes = {
  id: 'potatoes',
  name: 'Roast Potatoes',
  instructions: [
    'Heat the oven to 425°F.',
    'Cut the potatoes into chunks.',
    'Toss with oil and roast 40 minutes.',
  ],
};
const stew = {
  id: 'stew',
  name: 'Beef Stew',
  instructions: ['Brown the beef in batches.', 'Simmer covered 2 hours.'],
};
const cake = {
  id: 'cake',
  name: 'Lemon Cake',
  instructions: ['Mix the batter.', 'Bake at 350°F for 35 minutes.'],
};
const chicken = {
  id: 'chicken',
  name: 'Grilled Chicken',
  instructions: ['Marinate the chicken overnight.', 'Grill 12 minutes, turning once.'],
};

describe('a step as a task', () => {
  it('reads the time from the step, and guesses honestly when there is none', () => {
    expect(stepTask('Simmer 10–12 minutes.')).toMatchObject({ minutes: 10, estimate: false });
    expect(stepTask('Dice the onion.')).toMatchObject({ minutes: 10, estimate: true });
  });

  it('knows what needs the cook, and what it ties up', () => {
    expect(stepTask('Dice the onion.').attention).toBe(1);
    expect(stepTask('Roast at 425°F for 30 minutes.')).toMatchObject({
      attention: 0.2,
      oven: 425,
      burner: false,
    });
    expect(stepTask('Sear in a hot skillet 3 minutes.').burner).toBe(true);
    expect(stepTask('Chill 4 hours.')).toMatchObject({ attention: 0, lead: true });
    expect(stepTask('Marinate overnight.')).toMatchObject({
      minutes: 720,
      estimate: true,
      lead: true,
    });
  });
});

it('knows what holds and what cannot wait', () => {
  expect(holdMinutes({ name: 'Beef Stew' })).toBe(60);
  expect(holdMinutes({ name: 'Garlic Pasta' })).toBe(20);
  expect(holdMinutes({ name: 'Salmon with Rice' })).toBe(5);
});

describe('building the timeline', () => {
  it('ends with the meal on the table at serve time', () => {
    const plan = buildTimeline([salmon], SERVE);
    const last = plan.tasks[plan.tasks.length - 1];
    expect(last.text).toBe('Plate the seared salmon');
    expect(last.end).toEqual(SERVE);
    expect(plan.tasks.map((t) => t.text)).toEqual([
      'Pat the salmon dry and season it.',
      'Sear in a hot skillet 4 minutes a side.',
      'Plate the seared salmon',
    ]);
  });

  it('heats the oven before it is needed, and leaves out the step that only says so', () => {
    const plan = buildTimeline([potatoes], SERVE);
    const heat = plan.tasks.find((t) => /Heat the oven to 425°F/.test(t.text));
    const roast = plan.tasks.find((t) => /roast 40/.test(t.text));
    expect(heat.end).toEqual(roast.start);
    expect(plan.tasks.filter((t) => /oven/i.test(t.text))).toHaveLength(1);
    expect(roast.where).toBe('Oven 425°F');
  });

  it('never needs the cook in two places, and puts what cannot wait last', () => {
    const plan = buildTimeline([stew, salmon, potatoes], SERVE);
    const handsOn = plan.tasks.filter((t) => t.attention === 'hands-on');
    handsOn.forEach((a, i) =>
      handsOn.slice(i + 1).forEach((b) => {
        expect(a.start < b.end && b.start < a.end).toBe(false);
      })
    );
    const plated = plan.tasks.filter((t) => t.text.startsWith('Plate'));
    expect(plated[plated.length - 1].text).toBe('Plate the seared salmon');
    // The stew is started first: two hours of simmering.
    expect(plan.tasks[0].recipeName).toBe('Beef Stew');
    expect(minutesBefore(plan.startAt)).toBeGreaterThan(120);
  });

  it('reads a temperature in Celsius, and heats an oven with none given', () => {
    const metric = {
      id: 'm',
      name: 'Sheet Pan Salmon',
      instructions: ['Heat the oven to 220C.', 'Roast for 15 minutes.'],
    };
    const plan = buildTimeline([metric], SERVE);
    expect(plan.tasks.map((t) => t.text)).toContain('Heat the oven to 220°C');
    expect(plan.tasks.find((t) => t.text === 'Roast for 15 minutes.').where).toBe('Oven 220°C');
    const unknown = buildTimeline(
      [{ id: 'u', name: 'Tray Bake', instructions: ['Bake 20 minutes.'] }],
      SERVE
    );
    expect(unknown.tasks[0].text).toBe('Heat the oven');
  });

  it('keeps the oven at one temperature at a time', () => {
    const plan = buildTimeline([cake, potatoes], SERVE);
    const oven = plan.tasks.filter((t) => t.where?.startsWith('Oven') && !/oven/i.test(t.text));
    const [a, b] = oven;
    expect(a.start < b.end && b.start < a.end).toBe(false);
    expect(
      plan.tasks.some(
        (t) => /^Turn the oven (up|down) to/.test(t.text) || /Heat the oven/.test(t.text)
      )
    ).toBe(true);
  });

  it('puts an overnight wait the day before, and calls it out first', () => {
    const plan = buildTimeline([chicken], SERVE);
    expect(plan.phases[0]).toMatchObject({ key: 'dayBefore', label: 'The day before' });
    expect(plan.firstWait.text).toBe('Marinate the chicken overnight.');
    expect(plan.firstWait.end <= new Date(2026, 11, 5, 8, 0)).toBe(true);
    expect(plan.estimated).toBe(true);
  });

  it('groups the day into phases', () => {
    const plan = buildTimeline([chicken, stew, salmon, potatoes], SERVE);
    expect(plan.phases.map((p) => p.key)).toEqual(['dayBefore', 'earlier', 'last2h', 'last30']);
  });

  it('says when a dish will sit too long', () => {
    const fry = (id, name) => ({
      id,
      name,
      instructions: ['Fry, stirring all the time, 20 minutes.'],
    });
    const plan = buildTimeline([fry('a', 'Fried Rice'), fry('b', 'Fried Noodles')], SERVE);
    expect(plan.warnings).toEqual([
      expect.stringMatching(/^Fried \w+ will wait about \d+ minutes before it is served/),
    ]);
  });

  it('dresses the salad just before it goes out, not before the other plates', () => {
    const salad = {
      id: 'salad',
      name: 'Green Salad',
      instructions: ['Whisk the dressing.', 'Toss the salad with the dressing.'],
    };
    const plan = buildTimeline([stew, potatoes, salad], SERVE);
    const toss = plan.tasks.find((t) => t.text.startsWith('Toss the salad'));
    const plate = plan.tasks.find((t) => t.text === 'Plate the green salad');
    expect(plate.start - toss.end).toBe(0);
    expect(plan.warnings).toEqual([]);
  });

  it('copes with nothing to cook', () => {
    expect(buildTimeline([], SERVE)).toMatchObject({ tasks: [], startAt: null, firstWait: null });
    expect(buildTimeline([{ name: 'Takeout' }], SERVE).tasks).toEqual([]);
  });
});

it('labels durations', () => {
  expect(durationLabel(10)).toBe('10 min');
  expect(durationLabel(75, true)).toBe('about 1 hr 15 min');
  expect(durationLabel(120)).toBe('2 hr');
});
