const finite = value => typeof value === 'number' && Number.isFinite(value);
const clamp = value => Math.max(0, Math.min(1, value));

// Ordered channel groups that hand spacing switches on one after another. The
// Movement Lab pars hang in two rows of nine, with channels 9 and 10 at centre.
export const DISTANCE_PATTERNS = {
  centre: [[9, 10], [7, 8, 11, 12], [5, 6, 13, 14], [3, 4, 15, 16], [1, 2, 17, 18]],
  line: [[4], [6], [8], [10]],
};
export const formatSteps = steps => (Array.isArray(steps) ? steps : []).map(group => group.join(' ')).join(' | ');
export function parseSteps(text) {
  const steps = String(text).split(/[|\n;]/).map(part => part.trim()).filter(Boolean)
    .map(part => part.split(/[\s,/]+/).filter(Boolean).map(Number));
  const all = steps.flat();
  if (!steps.length) throw Error('Enter at least one step, for example 9 10 | 7 8 11 12.');
  if (steps.length > 12 || steps.some(group => group.length > 8)) throw Error('Use at most 12 steps of up to 8 channels each.');
  if (all.some(channel => !Number.isInteger(channel) || channel < 1 || channel > 99999)) throw Error('Steps may contain only whole channel numbers.');
  if (new Set(all).size !== all.length) throw Error('A channel can appear in only one step.');
  return steps;
}
// The menu patterns are composed around the performer, so the bridge supplies them.
const patternOf = (steps, patterns, styled) => styled && Object.keys(patterns || {}).find(name =>
  formatSteps(patterns[name].steps) === formatSteps(steps)) || 'custom';

// Projected spacing is independent of hand order and camera mirroring. It is
// calibrated in the camera frame, rather than presented as physical distance.
// Matches the bridge: the steps fill continuously, with a small margin at each end.
const STEP_END = .06;
function stepFill(normalized, total) {
  const fill = total * clamp((normalized - STEP_END) / (1 - 2 * STEP_END));
  return {fill, steps:Math.floor(fill + .02)};
}
export function handDistancePreview(config, observation) {
  const hands = observation?.hands, body = config.distance_unit === 'shoulder';
  const stepped = Array.isArray(config.distance_steps) && config.distance_steps.length > 0;
  // Touching hands are reported as joined: one visible hand where the pair was.
  const joined = observation?.hands_joined === true && Array.isArray(hands) && hands.length >= 1;
  const measured = body ? observation?.body_distance : observation?.distance;
  const distance = joined && !finite(measured) ? 0 : measured;
  if (!joined && (!Array.isArray(hands) || hands.length !== 2 ||
      !hands.every(hand => finite(hand.confidence) && hand.confidence >= config.hand_confidence))) {
    return {ready:false, reason:'Keep both hands clearly visible. The last light level stays in effect.'};
  }
  if (!finite(distance) || distance < 0 || distance > (body ? 12 : 4)) {
    return {ready:false, reason:body ? 'Keep both hands and both shoulders in the picture. The last light level stays in effect.' :
      'Keep both hands clearly visible. The last light level stays in effect.'};
  }
  if (!finite(config.close) || !finite(config.far) || config.far - config.close < .01) {
    return {ready:false, reason:'Set your close and wide positions below before controlling the lights.'};
  }
  if (!finite(config.intensity_min) || !finite(config.intensity_max) ||
      config.intensity_min < 0 || config.intensity_max > 100 || config.intensity_min >= config.intensity_max) {
    return {ready:false, reason:'Save a brightness range between 0% and 100%.'};
  }
  let normalized = clamp((distance - config.close) / (config.far - config.close));
  if (config.reverse) normalized = 1 - normalized;
  const total = Array.isArray(config.distance_steps) ? config.distance_steps.length : 0;
  return {ready:true, normalized, level:config.intensity_min + normalized * (config.intensity_max - config.intensity_min),
    ...(total ? {total, ...stepFill(normalized, total)} : {})};
}

export function mountHandDistance(root, {getState, client, configure, calibrate, onEdited=()=>{}, notify,
    countdown=3, delay=ms=>new Promise(resolve=>setTimeout(resolve, ms))}) {
  const doc = root.ownerDocument;
  const byId = id => doc.getElementById(id);
  const mode = byId('cameraMode');
  const channel = byId('distanceChannel'), minimum = byId('distanceMin'), maximum = byId('distanceMax');
  const status = byId('distanceStatus'), value = byId('distanceLevel'), meter = byId('distanceMeter');
  const close = byId('distanceClose'), far = byId('distanceFar'), save = byId('saveDistance');
  const pattern = byId('distancePattern'), stepsField = byId('distanceSteps'), direction = byId('distanceDirectionSelect');
  const advanced = byId('distanceAdvanced'), dots = byId('distanceDots');
  const mark = (id, number, done) => set(byId(id), done ? '✓' : String(number));
  let draft = false, working = false, observation = null, current = null;
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const run = fn => async () => {
    if (working) return;
    working = true;
    try { await fn(); }
    catch (error) { notify(error.message, true); }
    finally { working = false; onState(getState()); }
  };
  mode.onchange = run(async () => {
    const c = getState().config, next = mode.value;
    if (draft) { mode.value=c.mode; throw Error('Save the edited pattern before switching camera control.'); }
    const patch = {mode:next};
    if (next === 'intensity') Object.assign(patch, {
      target_type:'chan', target:c.target_type === 'chan' && c.target ? c.target : '10',
      intensity_min:c.intensity_min ?? 0, intensity_max:c.intensity_max ?? 100,
      ...(c.distance_steps?.length ? {distance_steps:c.distance_steps} : getState().patterns?.breath ?
        {distance_steps:getState().patterns.breath.steps, distance_step_styles:getState().patterns.breath.styles} : {distance_steps:DISTANCE_PATTERNS.centre}),
      ...(c.input_source === 'speech' ? {input_source:'both'} : {})
    });
    await configure(patch);
    draft = false;
    notify(next === 'intensity' ? 'Hand distance selected. Choose a pattern and set your close and wide positions. Output is paused.' : 'Camera control saved. Your gesture and speech mappings are kept. Output is paused.');
  });
  // Breath is composed around the performer, so the bridge supplies its steps and colours.
  const preset = () => getState().patterns?.[pattern.value];
  const presetSteps = () => preset()?.steps;
  const edited = field => () => {
    if (!draft) onEdited();
    draft = true;
    if (field === pattern && presetSteps()) stepsField.value = formatSteps(presetSteps());
    if (field === stepsField) pattern.value = 'custom';
    if (pattern.value === 'custom') advanced.open = true;
    save.disabled = false; set(save, 'Save pattern'); mark('distanceMark1', 1, false);
    set(status, 'Unsaved pattern. Choose Save pattern to use it.');
  };
  for (const field of [channel, minimum, maximum, stepsField]) field.oninput = edited(field);
  // A menu choice is complete as soon as it is picked, so it saves at once.
  // Typed steps and levels wait for Save pattern.
  for (const field of [pattern, direction]) field.onchange = () => {
    if (draft || pattern.value === 'custom') return edited(field)();
    if (field === pattern) stepsField.value = formatSteps(presetSteps());
    return run(saveDraft)();
  };
  async function saveDraft() {
    if (![channel, minimum, maximum].every(field => field.value.trim() !== '')) throw Error('Enter a channel and both brightness limits.');
    const target = Number(channel.value), low = Number(minimum.value), high = Number(maximum.value);
    if (!Number.isInteger(target) || target < 1 || target > 99999) throw Error('Enter a channel number between 1 and 99999.');
    if (!finite(low) || !finite(high) || low < 0 || high > 100 || low >= high) throw Error('Use a brightness range from 0% to 100%, with the maximum above the minimum.');
    const steps = parseSteps(stepsField.value);
    await configure({mode:'intensity', target_type:'chan', target:String(target), intensity_min:low, intensity_max:high,
      distance_steps:steps, reverse:direction.value === 'close',
      distance_step_styles:preset() && formatSteps(steps) === formatSteps(preset().steps) ? preset().styles : []});
    draft = false;
    notify('Pattern saved. Output is paused.');
  }
  save.onclick = run(saveDraft);
  // Both hands are in the picture during calibration, so the click starts a
  // countdown and the position is read when it ends.
  const capture = (button, position, pose) => run(async () => {
    if (draft) throw Error('Save the edited pattern first.');
    const label = button.textContent;
    try {
      for (let left = countdown; left > 0; left--) {
        set(button, `${pose} · ${left}`);
        await delay(1000);
      }
      await calibrate(position);
    } finally { set(button, label); }
  });
  close.onclick = capture(close, 'close', 'Hold hands close');
  far.onclick = capture(far, 'far', 'Hold hands wide');
  function renderInput() {
    if (!current || root.hidden || draft) return;
    const c = current.config, predicted = handDistancePreview(c, observation);
    const intensity = current.telemetry?.intensity;
    const ready = predicted.ready;
    const level = ready && finite(intensity?.level) ? intensity.level : predicted.level;
    const total = c.distance_steps?.length || 0;
    const kept = true, bodyUnit = c.distance_unit === 'shoulder';
    const closeSaved = kept && finite(c.close), farSaved = kept && finite(c.far);
    const savedText = bodyUnit ? '✓ Saved · works at any camera distance' : '✓ Saved · for this camera distance';
    set(byId('distanceCloseState'), closeSaved ? savedText : 'Not set yet');
    set(byId('distanceFarState'), farSaved ? savedText : 'Not set yet');
    mark('distanceMark1', 1, total > 0); mark('distanceMark2', 2, closeSaved && farSaved); mark('distanceMark3', 3, ready);
    // The dots follow the camera directly, so they move the moment the hands do.
    const full = ready ? predicted.steps || 0 : 0, part = ready && (predicted.fill || 0) - full > .15 && full < total;
    set(dots, total ? ('●'.repeat(full) + (part ? '◐' : '')).padEnd(total, '○') : '');
    set(byId('distanceCalibration'), `Close: ${kept && finite(c.close) ? 'saved' : 'not set'} · Wide: ${kept && finite(c.far) ? 'saved' : 'not set'}${bodyUnit && total ? ' · measured against shoulder width' : ''}`);
    const zone = new Set(current.clear_zone || []), inZone = (c.distance_steps || []).flat().filter(channel => zone.has(channel));
    const hint = byId('distanceZoneHint');
    hint.hidden = !inZone.length;
    set(hint, inZone.length ? `This pattern lights ${inZone.join(', ')}, which are on the performer or the camera. Choose Breath or Single file to keep the effect behind the performer.` : '');
    if (total) {
      // The bridge adds a margin at each boundary; show its count when it has one.
      const lit = ready ? predicted.steps : null;
      set(value, lit === null ? '—' : `${lit} of ${total}`);
      meter.value = lit === null ? 0 : predicted.fill / total;
      set(byId('distanceTargetLabel'), c.distance_step_styles?.length ? `${total} ${total === 1 ? 'step' : 'steps'} · each one warmer and dimmer with distance` :
        `${total} ${total === 1 ? 'step' : 'steps'} · off ${c.intensity_min}% · on ${c.intensity_max}%`);
      set(byId('distanceDirection'), c.reverse ? 'Closing your hands adds lights; opening them removes lights.' : 'Opening your hands adds lights; closing them removes lights.');
      set(status, !ready ? predicted.reason : current.armed ?
        (intensity?.reason || 'Open or close your hands to step the lights.') :
        'Preview only. The stage follows your hands; physical lights change after Go live.');
      return;
    }
    set(value, ready && finite(level) ? `${Math.round(level)}%` : '—');
    meter.value = ready && finite(level) ? level / 100 : 0;
    set(byId('distanceTargetLabel'), 'No pattern saved. Choose a pattern and Save pattern.');
    set(status, !ready ? predicted.reason : 'Choose a pattern and Save pattern to step the lights.');
  }
  function onState(s) {
    if (!s) return;
    current = s;
    const c = s.config, locked = !!s.owner && s.owner !== client;
    mode.value = c.mode;
    mode.disabled = locked || working;
    root.hidden = c.mode !== 'intensity';
    if (!draft) {
      channel.value = c.target || '10'; minimum.value = c.intensity_min ?? 0; maximum.value = c.intensity_max ?? 100;
      const steps = c.distance_steps?.length ? c.distance_steps : DISTANCE_PATTERNS.centre;
      stepsField.value = formatSteps(steps); pattern.value = patternOf(steps, s.patterns, c.distance_step_styles?.length > 0); direction.value = c.reverse ? 'close' : 'open';
    }
    for (const field of [channel, minimum, maximum, close, far, save, pattern, stepsField, direction]) field.disabled = locked || working;
    // Nothing to save until something changes, unless no pattern is stored yet.
    const stored = !!c.distance_steps?.length;
    if (!draft) { save.disabled = locked || working || stored; set(save, stored ? 'Pattern saved' : 'Save pattern'); }
    renderInput();
  }
  return {onState, onFrame(next) { observation = next; renderInput(); }, hasEdits:() => draft, saveDraft};
}
