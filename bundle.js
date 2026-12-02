(() => {
  // work/layzspa-pages-source/core.mjs
  var days = ["Poniedzia\u0142ek", "Wtorek", "\u015Aroda", "Czwartek", "Pi\u0105tek", "Sobota", "Niedziela"];
  var roles = {
    water: ["Temperatura", 40],
    target: ["Termostat", 420],
    filter: ["Filtracja", 130],
    heat: ["Grzanie", 130],
    air: ["AirJet", 130],
    u1: ["Dane harmonogramu 1", 420],
    u2: ["Dane harmonogramu 2", 420],
    ft: ["Czas filtracji", 700],
    ht: ["Czas grzania", 700],
    reset: ["Reset licznik\xF3w", 130]
  };
  var normalize = (text) => String(text != null ? text : "").toLowerCase().trim().replace(/\s+/g, " ");
  var deviceId = (ch) => {
    var _a, _b, _c;
    return (_c = (_b = ch.iodeviceId) != null ? _b : (_a = ch.iodevice) == null ? void 0 : _a.id) != null ? _c : ch.ioDeviceId;
  };
  var fold = (text) => normalize(text).normalize("NFD").replace(new RegExp("\\p{M}", "gu"), "").replace(/ł/g, "l");
  var nameOf = (ch, key) => {
    var _a, _b, _c;
    return String((_c = (_b = (_a = ch[key]) == null ? void 0 : _a.name) != null ? _b : ch[key + "Name"]) != null ? _c : typeof ch[key] === "string" ? ch[key] : "").toUpperCase();
  };
  var idOf = (ch, key) => {
    var _a, _b, _c;
    return Number((_c = (_b = (_a = ch[key]) == null ? void 0 : _a.id) != null ? _b : ch[key + "Id"]) != null ? _c : ch[key]);
  };
  var relay = (ch) => ([90, 130].includes(idOf(ch, "function")) || /POWERSWITCH/.test(nameOf(ch, "function"))) && (!nameOf(ch, "type") || /RELAY|POWERSWITCH/.test(nameOf(ch, "type")));
  var hvac = (ch) => (idOf(ch, "function") === 420 || /HVAC_THERMOSTAT/.test(nameOf(ch, "function"))) && (!nameOf(ch, "type") || /HVAC/.test(nameOf(ch, "type")));
  var measurement = (ch) => !relay(ch) && !hvac(ch) && ([700, 710, 520, 530].includes(idOf(ch, "function")) || [9e3, 9010].includes(idOf(ch, "type")) || /GENERAL.?PURPOSE|IMPULSE|MEASUREMENT/.test(nameOf(ch, "function") + " " + nameOf(ch, "type")));
  var counterCaption = (caption, key) => key === "ft" ? /^(?=.*czas)(?=.*filtracj)(?!.*grzan)|filtration time|filter time/.test(caption) : /^(?=.*czas)(?=.*grzan)(?!.*filtracj)|heating time|heat time/.test(caption);
  function eligibleChannel(ch, key) {
    if (key === "ft" || key === "ht") return measurement(ch);
    if (key === "reset") return relay(ch) || [90, 140].includes(idOf(ch, "function")) || /ACTION_TRIGGER|LIGHTSWITCH/.test(nameOf(ch, "function"));
    if (key === "target" || key === "u1" || key === "u2") return hvac(ch);
    if (key === "water") return (idOf(ch, "function") === 40 || /THERMOMETER/.test(nameOf(ch, "function")) && !/HVAC|HUMIDITY/.test(nameOf(ch, "function"))) && (!nameOf(ch, "type") || /THERMOMETER|TEMPERATURE/.test(nameOf(ch, "type")));
    return relay(ch);
  }
  function mapChannels(channels2, device2) {
    var _a, _b, _c;
    const result = {};
    const selected = channels2.filter((ch) => String(deviceId(ch)) === String(device2));
    for (const [key, [caption]] of Object.entries(roles)) {
      const match = selected.filter((ch) => {
        const label = fold(ch.caption);
        if (key === "ft" || key === "ht") return counterCaption(label, key) && !relay(ch) && !hvac(ch);
        if (!eligibleChannel(ch, key)) return false;
        if (key === "air") return label.replace(/ /g, "") === "airjet";
        if (key === "reset") return /reset licznik|reset counter/.test(label);
        return label === fold(caption);
      });
      if (match.length === 1) result[key] = match[0].id;
    }
    const unsigned = selected.filter((ch) => measurement(ch) && fold(ch.caption) === "general purpose measurement");
    if (unsigned.length === 2 && unsigned.every((ch) => Number.isInteger(ch.channelNumber)) && unsigned[0].channelNumber !== unsigned[1].channelNumber) {
      unsigned.sort((a, b) => a.channelNumber - b.channelNumber);
      (_a = result.ft) != null ? _a : result.ft = unsigned[0].id;
      (_b = result.ht) != null ? _b : result.ht = unsigned[1].id;
    }
    const reset = selected.filter((ch) => relay(ch) && fold(ch.caption) === "relay" && !Object.values(result).includes(ch.id));
    if (reset.length === 1) (_c = result.reset) != null ? _c : result.reset = reset[0].id;
    return result;
  }
  function withFiltrationTail(filtration, heating, minutes) {
    if (![0, 15, 30, 45, 60].includes(minutes)) throw Error("Wybierz prawid\u0142owy czas filtracji.");
    if (!minutes) return filtration;
    const slots = activeSlots(filtration);
    const heatSlots = activeSlots(heating);
    for (let i = 0; i < 672; i++) {
      if (heatSlots[i] && !heatSlots[(i + 1) % 672])
        for (let q = 1; q <= minutes / 15; q++) slots[(i + q) % 672] = true;
    }
    const week = emptyWeek();
    week.programSettings[1] = program(21);
    week.quarters = slots.map((on) => on ? 1 : 0);
    return decodeWeek(week, "u1");
  }
  function groupSchedule(windows) {
    var _a;
    const groups = /* @__PURE__ */ new Map();
    for (const { day: day2, ...window2 } of windows) {
      const key = [window2.start, window2.end, window2.temp, (_a = window2.after) != null ? _a : 0].join(":");
      if (!groups.has(key)) groups.set(key, { ...window2, days: [] });
      const group = groups.get(key);
      if (!group.days.includes(day2)) group.days.push(day2);
    }
    return [...groups.values()].map((group) => ({ ...group, days: group.days.sort((a, b) => a - b) })).sort((a, b) => a.days[0] - b.days[0] || a.start - b.start);
  }
  function expandSchedule(groups) {
    return groups.flatMap ? groups.flatMap(({ days: days2, ...window2 }) => days2.map((day2) => ({ day: day2, ...window2 }))) : groups.reduce((all, { days: days2, ...window2 }) => all.concat(days2.map((day2) => ({ day: day2, ...window2 }))), []);
  }
  function projectFiltration(filtration, heating) {
    var _a;
    const active = activeSlots(heating);
    let result = filtration;
    for (const window2 of heating) {
      const after = (_a = window2.after) != null ? _a : 0;
      const next = (window2.day * 96 + window2.end) % 672;
      if (after && !active[next]) result = withFiltrationTail(result, [window2], after);
    }
    return result;
  }
  function activeSlots(windows) {
    const slots = Array(672).fill(false);
    for (const { day: day2, start, end } of windows) {
      if (![day2, start, end].every(Number.isInteger) || day2 < 0 || day2 > 6 || start < 0 || end > 96 || end <= start)
        throw Error("Nieprawid\u0142owy przedzia\u0142 harmonogramu.");
      slots.fill(true, day2 * 96 + start, day2 * 96 + end);
    }
    return slots;
  }
  var program = (temp) => ({ mode: "HEAT", setpointTemperatureHeat: temp, setpointTemperatureCool: null });
  var emptyWeek = () => ({
    quarters: Array(672).fill(0),
    programSettings: { 1: program(19), 2: program(19), 3: program(19), 4: program(19) }
  });
  function validateWeek(week) {
    var _a;
    if (((_a = week == null ? void 0 : week.quarters) == null ? void 0 : _a.length) !== 672 || !week.quarters.every((n) => Number.isInteger(n) && n >= 0 && n <= 4) || ![1, 2, 3, 4].every((n) => {
      var _a2, _b;
      return Number.isFinite((_b = (_a2 = week.programSettings) == null ? void 0 : _a2[n]) == null ? void 0 : _b.setpointTemperatureHeat);
    }))
      throw Error("Nieprawid\u0142owy WeeklySchedule.");
    return week;
  }
  function decodeWeek(week, kind) {
    var _a;
    validateWeek(week);
    const windows = [];
    for (let day2 = 0; day2 < 7; day2++) {
      let start = 0, previous = null;
      for (let q = 0; q <= 96; q++) {
        const id = q === 96 ? 0 : week.quarters[day2 * 96 + q];
        const temp = (_a = week.programSettings[id]) == null ? void 0 : _a.setpointTemperatureHeat;
        if (kind === "u1" && id && Math.round(temp * 100) === 2e3) throw Error("Niejednoznaczny program U1 (20\xB0C).");
        const value = id ? kind === "u1" ? temp > 20 ? 21 : null : temp : null;
        if (value === previous) continue;
        if (previous !== null) windows.push({ day: day2, start, end: q, temp: previous });
        start = q;
        previous = value;
      }
    }
    return windows;
  }
  function encodeWeek(windows, kind, before = emptyWeek()) {
    validateWeek(before);
    const week = emptyWeek();
    const temps = [...new Set(windows.map((w) => kind === "u1" ? 21 : w.temp))];
    if (temps.length > 4) throw Error("U2 obs\u0142uguje maksymalnie 4 r\xF3\u017Cne temperatury.");
    const ids = /* @__PURE__ */ new Map();
    for (const temp of temps) {
      const id = [1, 2, 3, 4].find((n) => kind === "u1" ? before.programSettings[n].setpointTemperatureHeat > 20 : before.programSettings[n].setpointTemperatureHeat === temp);
      if (id) ids.set(temp, id);
    }
    for (const temp of temps) if (!ids.has(temp)) ids.set(temp, [1, 2, 3, 4].find((n) => ![...ids.values()].includes(n)));
    for (const id of [1, 2, 3, 4]) {
      const existing = before.programSettings[id].setpointTemperatureHeat;
      week.programSettings[id] = program(kind === "u1" && Math.round(existing * 100) === 2e3 ? 19 : existing);
    }
    for (const [temp, id] of ids) {
      const previous = week.programSettings[id].setpointTemperatureHeat;
      week.programSettings[id] = program(kind === "u1" && previous > 20 ? previous : temp);
    }
    for (const { day: day2, start, end, temp } of windows) {
      if (![day2, start, end].every(Number.isInteger) || day2 < 0 || day2 > 6 || start < 0 || end > 96 || start >= end || kind === "u2" && (!Number.isInteger(temp) || temp < 20 || temp > 40))
        throw Error("Sprawd\u017A godziny oraz temperatur\u0119 20\u201340\xB0C.");
      for (let q = start; q < end; q++) {
        const slot = day2 * 96 + q;
        if (week.quarters[slot]) throw Error("Przedzia\u0142y w tym dniu nak\u0142adaj\u0105 si\u0119.");
        week.quarters[slot] = ids.get(kind === "u1" ? 21 : temp);
      }
    }
    const edges = week.quarters.filter((id, i) => id !== week.quarters[(i + 671) % 672]).length;
    if (edges > 28) throw Error("Harmonogram przekracza 28 zdarze\u0144.");
    return week;
  }
  function createApi(request) {
    const path = (id) => {
      if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) throw Error("Brak kana\u0142u SUPLA.");
      return "channels/" + Number(id);
    };
    return {
      async list() {
        var _a, _b;
        const found = /* @__PURE__ */ new Map();
        for (let offset = 0; offset < 1e4; offset += 100) {
          const body = await request("channels?include=state&limit=100&offset=" + offset);
          const entries = Array.isArray(body) ? body : (_b = (_a = body.data) != null ? _a : body.items) != null ? _b : body.channels;
          if (!Array.isArray(entries)) throw Error("Nieprawid\u0142owa lista kana\u0142\xF3w.");
          const size = found.size;
          for (const entry of entries) found.set(entry.id, entry);
          if (entries.length < 100 || found.size === size) return [...found.values()];
        }
        throw Error("Nie uda\u0142o si\u0119 odczyta\u0107 ca\u0142ej listy kana\u0142\xF3w.");
      },
      action: (id, body) => request(path(id), "PATCH", body),
      async read(id) {
        var _a;
        return validateWeek((_a = (await request(path(id))).config) == null ? void 0 : _a.weeklySchedule);
      },
      async write(id, kind, windows, baseline) {
        var _a;
        const url = path(id);
        const configBefore = (await request(url)).config;
        const before = validateWeek(configBefore == null ? void 0 : configBefore.weeklySchedule);
        if (JSON.stringify(before) !== JSON.stringify(baseline)) throw Error("Harmonogram zmieni\u0142 si\u0119. Odczytaj go ponownie.");
        const weeklySchedule = encodeWeek(windows, kind, before);
        await request(url, "PUT", { config: { ...configBefore, weeklySchedule }, configBefore });
        const saved = validateWeek((_a = (await request(url)).config) == null ? void 0 : _a.weeklySchedule);
        if (saved.quarters.some((v, i) => v !== weeklySchedule.quarters[i]) || [1, 2, 3, 4].some((n) => saved.programSettings[n].setpointTemperatureHeat !== weeklySchedule.programSettings[n].setpointTemperatureHeat))
          throw Error("SUPLA nie potwierdzi\u0142a zapisanych warto\u015Bci.");
        return saved;
      }
    };
  }
  function mockTransport(initialWeeks = {}) {
    const clone = (value) => JSON.parse(JSON.stringify(value));
    const channels2 = Object.entries(roles).map(([key, [caption, fn]], index) => {
      var _a;
      return {
        id: index + 1,
        caption,
        function: { id: fn },
        iodeviceId: 1,
        state: {
          connected: true,
          ...key === "water" ? { temperature: 35.5 } : key === "target" ? { temperatureHeat: 37 } : key === "ft" ? { value: 1240 } : key === "ht" ? { value: 380 } : { on: false }
        },
        ...["u1", "u2"].includes(key) ? { config: { weeklySchedule: clone((_a = initialWeeks[key]) != null ? _a : emptyWeek()) } } : {}
      };
    });
    return async (url, method = "GET", body) => {
      if (url.startsWith("channels?")) return clone(channels2);
      const channel = channels2.find((ch) => ch.id === Number(url.split("/")[1]));
      if (!channel) throw Error("Brak kana\u0142u demo.");
      if (method === "PUT") channel.config = clone(body.config);
      if (method === "PATCH") {
        if (body.action === "HVAC_SET_TEMPERATURE") channel.state.temperatureHeat = body.temperature;
        else if (channel.caption === roles.reset[0]) for (const ch of channels2) {
          if ("value" in ch.state) ch.state.value = 0;
        }
        else channel.state.on = body.action === "TURN_ON";
      }
      return clone(channel);
    };
  }

  // work/layzspa-pages-source/stats.mjs
  var day = 864e5;
  var ranges = { "24 godz.": day, "7 dni": 7 * day, "30 dni": 30 * day, "Sezon": Infinity };
  var defaultEnergy = { price: 0, heat: 2050, filter: 60, air: 900 };
  function numberFrom(value) {
    if (typeof value === "string") value = value.trim().replace(",", ".");
    return value !== "" && value != null && typeof value !== "boolean" && Number.isFinite(Number(value)) ? Number(value) : null;
  }
  function timerValue(state2) {
    for (const key of ["value", "calculatedValue", "measurementValue", "measurement", "counter", "total"]) {
      const value = numberFrom(state2[key]);
      if (value !== null && value >= 0) return value;
    }
    return null;
  }
  function record(samples, sample) {
    const last = samples[samples.length - 1];
    if (last && sample.at <= last.at) return samples;
    const sameBucket = last && Math.floor(last.at / 3e5) === Math.floor(sample.at / 3e5) && ["heatOn", "filterOn", "airOn"].every((key) => last[key] === sample[key]);
    return [...(sameBucket ? samples.slice(0, -1) : samples).slice(-19999), sample];
  }
  function series(samples, metric2, range, now = Date.now(), energy = defaultEnergy) {
    var _a;
    const points = [];
    let previous = null;
    for (const sample of samples) {
      let value = (_a = sample[metric2]) != null ? _a : null;
      if (metric2 === "energy" || metric2 === "cost") {
        value = null;
        if (previous && sample.heat != null && previous.heat != null && sample.filter != null && previous.filter != null && sample.heat >= previous.heat && sample.filter >= previous.filter) {
          const config = { ...energy, ...previous.energy };
          const kwh = ((sample.heat - previous.heat) * config.heat + (sample.filter - previous.filter) * config.filter) / 6e4;
          value = metric2 === "cost" ? kwh * config.price : kwh;
        }
      }
      previous = sample;
      if (sample.at >= now - range && sample.at <= now) points.push({ at: sample.at, value });
    }
    return points;
  }
  function mockHistory(now = Date.now()) {
    return Array.from({ length: 121 }, (_, i) => ({
      at: now - (120 - i) * 36e5,
      water: 29 + i * 0.055 + Math.sin(i / 5) * 0.7,
      heat: Math.floor(i * 380 / 120),
      filter: Math.floor(i * 1240 / 120)
    }));
  }
  function timeBuckets(samples, metric2, period, from, to, energy = defaultEnergy) {
    var _a;
    const result = /* @__PURE__ */ new Map();
    let previous = null;
    const increments = series(samples, metric2, Infinity, to, energy);
    for (const point of increments) {
      let value = point.value;
      if (metric2 === "heat" || metric2 === "filter") {
        value = (previous == null ? void 0 : previous.value) != null && value != null && value >= previous.value ? value - previous.value : null;
      }
      previous = point;
      if (point.at < from || point.at > to || value === null) continue;
      const date = new Date(point.at);
      const bucket = period === "day" ? new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() : Math.floor(point.at / 36e5) * 36e5;
      result.set(bucket, ((_a = result.get(bucket)) != null ? _a : 0) + value);
    }
    return Array.from(result, ([at, value]) => ({ at, value }));
  }
  function observedCycles(samples, role) {
    const field = role + "On";
    let starts = null, minutes = 0, completed = 0, startedAt = null, previous = null;
    for (const sample of samples) {
      const on = sample[field];
      if (typeof on !== "boolean" || previous && sample.at - previous.at > 6e5) {
        startedAt = null;
        previous = null;
      }
      if (typeof on !== "boolean") continue;
      starts != null ? starts : starts = 0;
      if ((previous == null ? void 0 : previous[field]) === false && on) {
        starts++;
        startedAt = sample.at;
      }
      if ((previous == null ? void 0 : previous[field]) === true && !on && startedAt !== null) {
        completed++;
        minutes += (sample.at - startedAt) / 6e4;
        startedAt = null;
      }
      previous = sample;
    }
    return { starts, average: completed ? minutes / completed : null };
  }
  function chartMarkup(points, unit) {
    const valid = points.filter((p) => Number.isFinite(p.value));
    if (!valid.length) return "<p>Brak odczyt\xF3w w wybranym okresie.</p>";
    const latest = valid[valid.length - 1];
    const first = valid[0].at, last = latest.at;
    const min = Math.min(...valid.map((p) => p.value)), max = Math.max(...valid.map((p) => p.value));
    const point = (p) => [24 + 552 * (p.at - first) / Math.max(1, last - first), 112 - 92 * (p.value - min) / Math.max(1e-4, max - min)];
    const segments = [];
    let segment = [];
    for (const p of points) {
      if (Number.isFinite(p.value)) segment.push(point(p));
      else if (segment.length) {
        segments.push(segment);
        segment = [];
      }
    }
    if (segment.length) segments.push(segment);
    const lines = segments.map((path) => path.length === 1 ? '<circle cx="' + path[0][0] + '" cy="' + path[0][1] + '" r="4" fill="currentColor"/>' : '<polyline points="' + path.map((coords) => coords.join(",")).join(" ") + '" fill="none" stroke="currentColor" stroke-width="2"/>');
    const date = new Intl.DateTimeFormat("pl", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const format = new Intl.NumberFormat("pl", { maximumFractionDigits: 2 });
    return '<svg class="chart" viewBox="0 0 600 132" aria-hidden="true"><path d="M24 20H576M24 66H576M24 112H576" stroke="#47707f" fill="none"/>' + lines.join("") + '</svg><div class="chart-labels"><span>' + date.format(first) + "</span><span>" + date.format(last) + "</span></div><p>Ostatni odczyt <strong>" + format.format(latest.value) + " " + unit + "</strong> \xB7 min " + format.format(min) + " \xB7 maks " + format.format(max) + "</p>";
  }

  // work/layzspa-pages-source/features.mjs
  function thermostatArcPoint(fraction) {
    const angle = (150 + 240 * fraction) * Math.PI / 180;
    return { x: 130 + 100 * Math.cos(angle), y: 116 + 100 * Math.sin(angle) };
  }
  function thermostatArcValue(x, y) {
    const degrees = Math.atan2(y - 116, x - 130) * 180 / Math.PI;
    const relative = (degrees - 150 + 720) % 360;
    const clamped = relative <= 240 ? relative : relative < 300 ? 240 : 0;
    return 20 + Math.round(clamped / 12);
  }
  var alerts = {
    target: "Osi\u0105gni\u0119to ustawion\u0105 temperatur\u0119",
    filter: "Przypomnienie o filtrze",
    chlorine: "Przypomnienie o chlorze",
    water: "Przypomnienie o wymianie wody",
    cost: "Przekroczono ustawiony koszt energii",
    schedule: "Zako\u0144czono przedzia\u0142 harmonogramu"
  };
  var defaultAlerts = { target: true, filter: true, chlorine: true, water: true, cost: false, schedule: true, limit: 0 };
  var storageActions = {
    factory: ["Przywr\xF3\u0107 ustawienia pocz\u0105tkowe", "Usunie konfiguracj\u0119 PWA, histori\u0119, zapisane sezony i pozosta\u0142e dane w tej przegl\u0105darce."],
    login: ["Wyczy\u015B\u0107 dane logowania", "Wyloguje z SUPLA i usunie lokalne przypisania kana\u0142\xF3w po\u0142\u0105czenia."],
    history: ["Wyczy\u015B\u0107 lokaln\u0105 histori\u0119", "Usunie bie\u017C\u0105ce statystyki i zdarzenia. Zapisane sezony znajdziesz w archiwum."]
  };
  function wipeStorage(storage, action) {
    const prefix = "layzspa-pages-test:";
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!(key == null ? void 0 : key.startsWith(prefix))) continue;
      const local = key.slice(prefix.length);
      if (action === "factory" || action === "login" && local.startsWith("map:") && local !== "map:demo" || action === "history" && /^(history|inbox|seen|today-reset|month-reset):/.test(local)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  }
  function archiveSeason(samples, counters, energy, at = Date.now()) {
    var _a, _b;
    const { heat = null, filter = null } = counters;
    return {
      id: String(at),
      startedAt: (_b = (_a = samples[0]) == null ? void 0 : _a.at) != null ? _b : at,
      endedAt: at,
      heat,
      filter,
      energy,
      samples: samples.map((point) => ({ ...point, energy: { ...energy, ...point.energy } }))
    };
  }
  function weatherLabel(code, day2) {
    if (code === 0) return day2 ? "S\u0142onecznie" : "Bezchmurnie";
    if (code === 1 || code === 2) return "Cz\u0119\u015Bciowe zachmurzenie";
    if (code === 3) return "Pochmurno";
    if ([45, 48].includes(code)) return "Mg\u0142a";
    if (code >= 95) return "Burza";
    if ([71, 73, 75, 77, 85, 86].includes(code)) return "\u015Anieg";
    if (code >= 51 && code <= 82) return "Deszcz";
    return "Nieznane warunki";
  }
  function evaluateAlerts({ preferences, services: services2, sample, target, connected, previous, samples, energy, now = Date.now() }) {
    const events = [];
    const config = { ...defaultAlerts, ...preferences };
    const reached = connected !== false && Number.isFinite(target) && Number.isFinite(sample == null ? void 0 : sample.water) && sample.water >= target;
    if (config.target && reached && (previous == null ? void 0 : previous.target) === target && previous.reached === false)
      events.push({ id: "target:" + now, type: "target", body: "Woda osi\u0105gn\u0119\u0142a " + target + "\xB0C.", at: now });
    for (const type of ["filter", "chlorine", "water"]) {
      const service = services2[type];
      if (config[type] && (service == null ? void 0 : service.at) && service.days > 0 && now > service.at + service.days * 864e5)
        events.push({ id: type + ":" + service.at, type, body: "Termin obs\u0142ugi min\u0105\u0142.", at: now });
    }
    if (config.cost && config.limit > 0) {
      const date = new Date(now);
      const first = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
      const total = series(samples, "cost", now - first, now, energy).reduce((sum, point) => {
        var _a;
        return sum + ((_a = point.value) != null ? _a : 0);
      }, 0);
      if (total >= config.limit) events.push({ id: "cost:" + first, type: "cost", body: "Szacowany koszt w tym miesi\u0105cu: " + total.toFixed(2) + " z\u0142.", at: now });
    }
    return { events, baseline: { target, reached } };
  }

  // work/layzspa-pages-source/app.mjs
  var main = document.querySelector("#main");
  var notice = document.querySelector("#notice");
  var names = ["G\u0142\xF3wna", "Statystyki", "Harmonogram", "Ustawienia"];
  var controls = [["filter", "Filtracja", "filtration"], ["heat", "Grzanie", "heating"], ["air", "AirJet", "airjet"]];
  var routes = ["glowna", "statystyki", "harmonogram", "ustawienia"];
  var tabScroll = [0, 0, 0, 0];
  var openSettings = /* @__PURE__ */ new Set();
  var tab = 0;
  var token = "";
  var demo = true;
  var channels = [];
  var device = "";
  var mapping = {};
  var busy = false;
  var schedule = null;
  var scheduleEditor = null;
  var pendingScheduleDelete = null;
  var demoEnabledOverride = null;
  var manual = {};
  var mappingDraft = null;
  var issuer = "";
  var chartRange = "24 godz.";
  var metric = "water";
  var demoSchedules = /* @__PURE__ */ new Map();
  var theme = "night";
  var activeService = null;
  var serviceDialog = null;
  var serviceFeedback = "";
  var serviceFeedbackTimer = null;
  var installPrompt = null;
  var archiveMode = false;
  var selectedArchive = "";
  var resetOptions = false;
  var inbox = false;
  var statsDetail = null;
  var pendingStatsReset = null;
  var temperatureRange = "24 godz.";
  var weatherFailure = false;
  var alertBaseline = null;
  var pendingWipe = null;
  var dataRevision = 0;
  var editSupla = true;
  var suplaServer = "";
  var suplaFeedback = "";
  var disconnectPrompt = false;
  var deviceDetached = false;
  var arcDrag = null;
  var scheduleAlerts = /* @__PURE__ */ new Map();
  var demoHistory = mockHistory();
  var services = { chlorine: ["Chlor", 14], filter: ["Filtr", 60], water: ["Woda", 40] };
  var metrics = {
    water: ["Temperatura wody", "\xB0C"],
    heat: ["Czas grzania", "min"],
    filter: ["Czas filtracji", "min"],
    energy: ["Energia szacunkowa", "kWh"],
    cost: ["Koszt szacunkowy", "z\u0142"]
  };
  var details = {
    cost: "Koszt dzisiaj",
    energy: "Energia dzisiaj",
    heat: "Czas grzania",
    filter: "Czas filtracji",
    water: "Temperatura",
    events: "Historia zdarze\u0144",
    manage: "Zarz\u0105dzanie statystykami"
  };
  var statsResets = { today: "Reset danych dzisiejszych", month: "Reset miesi\u0105ca", history: "Wyczy\u015B\u0107 ca\u0142\u0105 histori\u0119" };
  function readLocal(key, fallback) {
    var _a;
    try {
      return (_a = JSON.parse(localStorage.getItem("layzspa-pages-test:" + key))) != null ? _a : fallback;
    } catch {
      return fallback;
    }
  }
  function saveLocal(key, value) {
    try {
      localStorage.setItem("layzspa-pages-test:" + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  var deviceKey = () => demo ? "demo" : issuer + ":" + device;
  var energySettings = () => ({ ...defaultEnergy, price: readLocal("price", 0), ...readLocal("energy", {}) });
  var historyKey = () => deviceKey() + ":" + [mapping.water, mapping.ft, mapping.ht].join("-");
  var mappingKey = (selected) => demo ? "map:demo" : "map:" + issuer + ":" + selected;
  function checkedOverrides(selected, overrides) {
    const result = {};
    for (const [role, id] of Object.entries(overrides != null ? overrides : {})) {
      if (!Object.prototype.hasOwnProperty.call(roles, role)) continue;
      if (id === null) {
        result[role] = null;
        continue;
      }
      const channel = channels.find((ch) => String(deviceId(ch)) === selected && ch.id === id);
      if (!channel || !eligibleChannel(channel, role) || Object.values(result).includes(id)) continue;
      result[role] = id;
    }
    return result;
  }
  function effectiveMapping(selected, overrides) {
    const result = selected ? mapChannels(channels, selected) : {};
    for (const [role, id] of Object.entries(overrides)) {
      if (id === null) {
        delete result[role];
        continue;
      }
      for (const key of Object.keys(result)) if (result[key] === id && key !== role) delete result[key];
      result[role] = id;
    }
    return result;
  }
  function applyMapping() {
    manual = checkedOverrides(device, readLocal(mappingKey(device), {}));
    mapping = effectiveMapping(device, manual);
  }
  function mappingControls() {
    var _a, _b;
    const selected = (_a = mappingDraft == null ? void 0 : mappingDraft.device) != null ? _a : device;
    const overrides = (_b = mappingDraft == null ? void 0 : mappingDraft.overrides) != null ? _b : manual;
    const current = effectiveMapping(selected, overrides);
    const items = channels.filter((ch) => String(deviceId(ch)) === selected);
    const devices = [...new Set(channels.map(deviceId).map(String).filter((id) => Number.isSafeInteger(Number(id)) && Number(id) > 0))];
    const grouped = devices.map((id) => {
      const list = channels.filter((ch) => String(deviceId(ch)) === id);
      const label = list.map((ch) => {
        var _a2, _b2, _c, _d;
        return (_d = (_c = (_a2 = ch.iodevice) == null ? void 0 : _a2.name) != null ? _c : (_b2 = ch.iodevice) == null ? void 0 : _b2.caption) != null ? _d : ch.iodeviceName;
      }).find((name) => typeof name === "string" && name.trim());
      return '<option value="'.concat(id, '" ').concat(id === selected ? "selected" : "", ">").concat(esc(label != null ? label : demo ? "Lay-Z-Spa (demo)" : "Urz\u0105dzenie"), " \xB7 ID ").concat(id, " \xB7 ").concat(list.length, " kana\u0142\xF3w</option>");
    });
    const describe = (ch) => {
      var _a2, _b2, _c, _d, _e;
      const kind = (_e = (_d = (_b2 = (_a2 = ch.function) == null ? void 0 : _a2.name) != null ? _b2 : ch.functionName) != null ? _d : (_c = ch.type) == null ? void 0 : _c.name) != null ? _e : ch.typeName;
      return (ch.caption || "Kana\u0142") + " \xB7 ID " + ch.id + (kind ? " \xB7 " + kind : "");
    };
    const channelRows = Object.entries(roles).map(([role, [label]]) => {
      const available2 = items.filter((ch) => eligibleChannel(ch, role)).sort((a, b) => {
        var _a2, _b2;
        return ((_a2 = a.channelNumber) != null ? _a2 : a.id) - ((_b2 = b.channelNumber) != null ? _b2 : b.id);
      });
      const actual = items.find((ch) => ch.id === current[role]);
      const currentLabel = actual ? describe(actual) : "Brak przypisania";
      const selection = overrides[role];
      return '<label class="mapping-choice"><span>'.concat(label, "</span>\n   <small>").concat(esc(currentLabel), '</small>\n   <select data-map="').concat(role, '">\n    <option value="auto" ').concat(selection === void 0 ? "selected" : "", '>Automatycznie</option>\n    <option value="none" ').concat(selection === null ? "selected" : "", ">\u2014 (brak)</option>\n    ").concat(available2.map((ch) => '<option value="'.concat(esc(ch.id), '" ').concat(selection === ch.id ? "selected" : "", "\n     ").concat(Object.entries(overrides).some(([key, id]) => key !== role && id === ch.id) ? "disabled" : "", ">").concat(esc(describe(ch)), "</option>")).join(""), "\n   </select></label>");
    });
    return '<label>Wybierz urz\u0105dzenie SUPLA <select id="device"><option value="">Wybierz urz\u0105dzenie</option>'.concat(grouped.join(""), "</select></label>\n  ").concat(selected ? '<p class="mapping-count" role="status">Przypisano '.concat(Object.keys(current).length, " z ").concat(Object.keys(roles).length, " kana\u0142\xF3w").concat(mappingDraft ? " \xB7 zmiany do zapisania" : "", "</p>\n   ").concat(channelRows.join("")) : "<p>Wybierz urz\u0105dzenie, aby zobaczy\u0107 kana\u0142y.</p>", '\n  <div class="row"><button id="mapping-auto" ').concat(selected ? "" : "disabled", '>Mapuj automatycznie</button>\n  <button id="mapping-save" ').concat(mappingDraft ? "" : "disabled", '>Zapisz mapowanie</button>\n  <button id="mapping-cancel" ').concat(mappingDraft ? "" : "disabled", '>Anuluj zmiany mapowania</button></div>\n  <details class="mapping-diagnostics"><summary>Diagnostyka kana\u0142\xF3w</summary>\n   <dl><dt>Wybrane urz\u0105dzenie</dt><dd>').concat(selected ? "ID " + esc(selected) : "\u2014", "</dd>\n   <dt>Odczytane kana\u0142y urz\u0105dzenia</dt><dd>").concat(items.length, "</dd>\n   <dt>Zapisane przypisania</dt><dd>").concat(Object.keys(mapping).length, "</dd></dl>\n  </details>");
  }
  function renderMapping(element) {
    var _a;
    const settings = main.querySelector('[data-section="map"] .settings-content');
    if (!settings) return;
    settings.innerHTML = mappingControls();
    const replacement = element.id ? settings.querySelector("#" + element.id) : settings.querySelector('[data-map="' + element.dataset.map + '"]');
    (_a = replacement != null ? replacement : settings.querySelector("#device")) == null ? void 0 : _a.focus();
  }
  var resetSchedule = () => {
    schedule = null;
    scheduleEditor = null;
    pendingScheduleDelete = null;
  };
  var demoScheduleEnabled = () => demoEnabledOverride != null ? demoEnabledOverride : readLocal("schedule-enabled:demo", true) !== false;
  function createDemoApi() {
    const stored = readLocal("schedule:demo", null);
    if (stored) {
      try {
        const enabled = demoScheduleEnabled();
        const weeks = {
          u1: encodeWeek(enabled ? projectFiltration(stored.filter, stored.heat) : [], "u1"),
          u2: encodeWeek(enabled ? stored.heat : [], "u2")
        };
        demoSchedules.set(Object.keys(roles).indexOf("u1") + 1, stored.filter);
        demoSchedules.set(Object.keys(roles).indexOf("u2") + 1, stored.heat);
        return createApi(mockTransport(weeks));
      } catch {
      }
    }
    return createApi(mockTransport());
  }
  var mock = createDemoApi();
  var api = () => mock;
  var state = (role) => {
    var _a, _b;
    return (_b = (_a = channels.find((c) => c.id === mapping[role])) == null ? void 0 : _a.state) != null ? _b : {};
  };
  var mins = (role) => {
    const st = state(role);
    const value = timerValue(st);
    return value === null ? "\u2014" : Math.floor(value / 60) + " godz. " + Math.floor(value % 60) + " min";
  };
  var clock = (n) => String(Math.floor(n / 4)).padStart(2, "0") + ":" + String(n % 4 * 15).padStart(2, "0");
  function updateScheduleFields(form) {
    const heat = form.elements.type.value === "u2";
    const fields = form.querySelector("#heating-fields");
    fields.hidden = !heat;
    fields.disabled = !heat;
    form.elements.tempText.value = form.elements.temp.value + "\xB0C";
    form.querySelector('[data-temperature-step="-1"]').disabled = Number(form.elements.temp.value) <= 20;
    form.querySelector('[data-temperature-step="1"]').disabled = Number(form.elements.temp.value) >= 40;
    const after = Number(form.elements.after.value);
    form.querySelector("#schedule-tail-caption").textContent = after ? "Po grzaniu filtracja potrwa jeszcze " + after + " min." : "Po grzaniu pompa dzia\u0142a zgodnie z harmonogramem filtracji.";
  }
  async function loadSchedules() {
    const revision = dataRevision;
    const source = api();
    const availableKinds = ["u1", "u2"].filter((kind) => mapping[kind]);
    const results = await Promise.all(availableKinds.map(async (kind) => {
      var _a;
      const id = mapping[kind];
      try {
        const week = await source.read(id);
        const windows = (_a = demo ? demoSchedules.get(id) : null) != null ? _a : decodeWeek(week, kind);
        return { kind, id, week, rules: groupSchedule(windows).map((rule) => ({ ...rule, type: kind })) };
      } catch (error) {
        return { kind, error: error.message };
      }
    }));
    if (revision !== dataRevision) return;
    const rules = [], weeks = {};
    for (const result of results) {
      if (result.error) continue;
      weeks[result.kind] = result.week;
      rules.push(...result.rules);
      scheduleAlerts.set(deviceKey() + ":" + result.id, result.week);
    }
    rules.sort((a, b) => a.type.localeCompare(b.type) || a.start - b.start || a.end - b.end || a.temp - b.temp);
    schedule = {
      rules,
      weeks,
      at: Date.now(),
      failed: results.filter((result) => result.error).length,
      missing: 2 - availableKinds.length
    };
  }
  async function saveScheduleRules(rules, enabled = demoScheduleEnabled()) {
    if (!demo || !(schedule == null ? void 0 : schedule.weeks.u1) || !(schedule == null ? void 0 : schedule.weeks.u2)) throw Error("Zapis jest dost\u0119pny w po\u0142\u0105czonym trybie demo.");
    const u1 = mapping.u1, u2 = mapping.u2;
    const beforeFilter = schedule.weeks.u1, beforeHeat = schedule.weeks.u2;
    const filter = expandSchedule(rules.filter((rule) => rule.type === "u1"));
    const heat = expandSchedule(rules.filter((rule) => rule.type === "u2"));
    const effective = projectFiltration(filter, heat);
    encodeWeek(filter, "u1", beforeFilter);
    encodeWeek(effective, "u1", beforeFilter);
    encodeWeek(heat, "u2", beforeHeat);
    const savedHeat = await mock.write(u2, "u2", enabled ? heat : [], beforeHeat);
    const savedFilter = await mock.write(u1, "u1", enabled ? effective : [], beforeFilter);
    demoSchedules.set(u1, filter);
    demoSchedules.set(u2, heat);
    const persisted = u1 === Object.keys(roles).indexOf("u1") + 1 && u2 === Object.keys(roles).indexOf("u2") + 1 && saveLocal("schedule:demo", { filter, heat });
    scheduleAlerts.set(deviceKey() + ":" + u1, savedFilter);
    scheduleAlerts.set(deviceKey() + ":" + u2, savedHeat);
    scheduleEditor = null;
    await loadSchedules();
    return persisted ? "Zapisano harmonogram demo." : "Zapisano harmonogram demo na czas tej sesji.";
  }
  function chooseScheduleTime(target) {
    const form = main.querySelector("#window");
    const picker = form.querySelector(".time-picker");
    const value = Number(form.elements[target].value);
    picker.dataset.target = target;
    picker.querySelector("h3").textContent = target === "start" ? "Godzina start" : "Godzina stop";
    picker.hidden = false;
    const hours = picker.querySelector("[data-wheel=hour]");
    hours.querySelector('[data-wheel-value="24"]').hidden = target !== "end" || value !== 96;
    setWheel(hours, Math.floor(value / 4));
    setWheel(picker.querySelector("[data-wheel=quarter]"), value % 4);
    hours.focus();
  }
  function paintWheel(wheel) {
    var _a, _b;
    const options = [...wheel.querySelectorAll("[data-wheel-value]:not([hidden])")];
    const step = (_a = options[0]) == null ? void 0 : _a.offsetHeight;
    if (!step) return Number((_b = wheel.dataset.selected) != null ? _b : 0);
    const index = Math.max(0, Math.min(options.length - 1, Math.round(wheel.scrollTop / step)));
    wheel.dataset.selected = String(index);
    wheel.setAttribute("aria-activedescendant", options[index].id);
    options.forEach((option, i) => {
      option.setAttribute("aria-selected", String(index === i));
      option.dataset.distance = String(Math.min(2, Math.abs(index - i)));
    });
    return index;
  }
  function setWheel(wheel, value) {
    const options = wheel.querySelectorAll("[data-wheel-value]:not([hidden])");
    const index = Math.min(options.length - 1, Math.max(0, value));
    wheel.scrollTop = index * options[0].offsetHeight;
    return paintWheel(wheel);
  }
  function wheelMarkup(part, numbers, label, unit = part === "hour" ? "godz." : "min") {
    return '<div class="wheel-column"><div class="schedule-wheel" role="listbox" tabindex="0" aria-label="'.concat(label, '" data-wheel="').concat(part, '">\n  ').concat(numbers.map((value, i) => '<div role="option" id="wheel-'.concat(part, "-").concat(i, '" data-wheel-value="').concat(i, '">').concat(String(value).padStart(2, "0"), "</div>")).join(""), "\n </div><span>").concat(unit, "</span></div>");
  }
  function finishScheduleTime(apply) {
    const form = main.querySelector("#window");
    const picker = form.querySelector(".time-picker");
    const target = picker.dataset.target;
    if (apply) {
      const hour = paintWheel(picker.querySelector("[data-wheel=hour]"));
      const quarter = paintWheel(picker.querySelector("[data-wheel=quarter]"));
      const selected = hour === 24 ? 96 : hour * 4 + quarter;
      form.elements[target].value = String(selected);
      markScheduleDirty(form);
      for (const name of ["start", "end"]) {
        form.querySelector('[data-pick-time="' + name + '"] strong').textContent = clock(Number(form.elements[name].value));
      }
    }
    picker.querySelector("[role=status]").textContent = "";
    picker.hidden = true;
    form.querySelector('[data-pick-time="' + target + '"]').focus();
  }
  function openScheduleEditor(index) {
    const rule = schedule.rules[index];
    const draft = rule ? { ...rule, temp: rule.type === "u2" ? rule.temp : 38 } : { type: "u1", days: [0, 1, 2, 3, 4], start: 32, end: 48, temp: 38, after: 0 };
    scheduleEditor = { index, draft, dirty: false };
    notice.textContent = "";
    render();
    main.querySelector("#schedule-dialog-title").focus();
  }
  function readScheduleDraft(form) {
    return {
      type: form.elements.type.value,
      days: [...form.querySelectorAll('[name="day"]:checked')].map((day2) => Number(day2.value)),
      start: Number(form.elements.start.value),
      end: Number(form.elements.end.value),
      temp: Number(form.elements.temp.value),
      after: Number(form.elements.after.value)
    };
  }
  function markScheduleDirty(form) {
    scheduleEditor.dirty = true;
    scheduleEditor.error = "";
    form.querySelector("#schedule-editor-error").textContent = "";
  }
  function closeScheduleEditor() {
    var _a;
    const index = scheduleEditor.index;
    scheduleEditor = null;
    notice.textContent = "";
    render();
    (_a = index < 0 ? main.querySelector("#schedule-add") : main.querySelector('[data-edit="' + index + '"]')) == null ? void 0 : _a.focus();
  }
  function cancelScheduleEditor() {
    if (!scheduleEditor.dirty) {
      closeScheduleEditor();
      return;
    }
    scheduleEditor.draft = readScheduleDraft(main.querySelector("#window"));
    scheduleEditor.confirmDiscard = true;
    render();
    main.querySelector("#schedule-keep-editing").focus();
  }
  function dismissScheduleDelete() {
    var _a;
    const index = pendingScheduleDelete;
    pendingScheduleDelete = null;
    render();
    (_a = main.querySelector('[data-remove="' + index + '"]')) == null ? void 0 : _a.focus();
  }
  var esc = (s) => String(s != null ? s : "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var available = (role) => demo && mapping[role] ? "" : "disabled";
  var bellIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 5-1 6-2 8h16c-1-2-2-3-2-8M10 19a2 2 0 0 0 4 0M12 1v1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var powerIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9M7 6a8 8 0 1 0 10 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var scheduleClockIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var editIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 12-12 4 4L8 20H4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  var deleteIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M8 6V3h8v3M6 6l1 14h10l1-14M10 10v6m4-6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var cloudIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17a4 4 0 1 1 1-7.9 5.2 5.2 0 0 1 10 1.4A3.3 3.3 0 1 1 18 17Z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  var sunIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" stroke="currentColor" stroke-width="1.6"/></svg>';
  var arcPath = "M43.3975 166 A100 100 0 1 1 216.6025 166";
  function lightGauge(value, target) {
    const ticks = Array.from({ length: 25 }, (_, i) => {
      const end = thermostatArcPoint(i / 24);
      const ratio = i % 4 === 0 ? 0.81 : 0.88;
      return '<path d="M'.concat(130 + (end.x - 130) * 0.94, " ").concat(116 + (end.y - 116) * 0.94, "L").concat(130 + (end.x - 130) * ratio, " ").concat(116 + (end.y - 116) * ratio, '" opacity="').concat(i % 4 === 0 ? 0.7 : 0.35, '"/>');
    }).join("");
    return '<div class="arc-gauge">\n <svg class="arc" viewBox="0 0 260 184" aria-hidden="true">\n  <defs><linearGradient id="temperature-color" x1="0%" y1="100%" x2="95%" y2="10%"><stop stop-color="#159bd1"/>\n   <stop offset=".58" stop-color="#49d0dc"/><stop offset="1" stop-color="#86e4a9"/></linearGradient></defs>\n  <path class="arc-track" d="'.concat(arcPath, '"/><path class="arc-progress" d="').concat(arcPath, '" pathLength="100"/>\n  <g class="arc-ticks">').concat(ticks, '</g><circle class="arc-thumb" r="7"/><path class="arc-hit" d="').concat(arcPath, '"/>\n </svg>\n <div class="arc-copy"><span>AKTUALNA</span><strong>').concat(value, '</strong><label for="target">Zadana <output id="target-value">').concat(target, "</output>\xB0C</label></div>\n </div>");
  }
  function paintTarget(slider) {
    const value = Number(slider.value), fraction = (value - 20) / 20;
    main.querySelector("#target-value").value = value;
    slider.style.setProperty("--level", fraction * 100 + "%");
    const progress = main.querySelector(".arc-progress");
    if (progress) {
      progress.style.visibility = fraction ? "visible" : "hidden";
      progress.setAttribute("stroke-dasharray", fraction * 100 + " 100");
      const { x, y } = thermostatArcPoint(fraction);
      const thumb = main.querySelector(".arc-thumb");
      thumb.setAttribute("cx", x);
      thumb.setAttribute("cy", y);
    }
  }
  var serviceGauge = (id, ratio) => {
    const progress = Math.max(0, Math.min(100, Math.floor((ratio != null ? ratio : 0) * 10) * 10));
    const color = ratio === null ? "unset" : ratio < 0.2 ? "late" : ratio < 0.5 ? "soon" : "fresh";
    return '<span class="service-icon '.concat(color, '"><svg viewBox="0 0 48 48" aria-hidden="true">\n <circle cx="24" cy="24" r="22.2" fill="none" stroke="var(--service-track)" stroke-width="3"/>\n ').concat(progress ? '<circle cx="24" cy="24" r="22.2" pathLength="100" stroke-dasharray="'.concat(progress, ' 100" transform="rotate(-90 24 24)" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>') : "", '</svg>\n <img alt="" src="./assets/layzspa_service_').concat(id, '.png"></span>');
  };
  var wave = '<svg class="tile-wave" viewBox="0 0 160 36" preserveAspectRatio="none" aria-hidden="true"><path d="M0 18Q40 9 80 22T160 16V36H0Z" fill="currentColor"/></svg>';
  var bubbles = '<svg class="tile-bubbles" viewBox="0 0 145 60" aria-hidden="true"><path fill="currentColor" opacity=".23" d="M0 60Q26 29 62 26T145 14V60Z"/><g fill="currentColor" fill-opacity=".09" stroke="currentColor" stroke-width="1.2"><circle cx="9" cy="49" r="4"/><circle cx="24" cy="29" r="7"/><circle cx="43" cy="42" r="11"/><circle cx="57" cy="23" r="5"/><circle cx="72" cy="35" r="8"/><circle cx="88" cy="20" r="4"/><circle cx="101" cy="47" r="10"/><circle cx="116" cy="28" r="7"/><circle cx="130" cy="51" r="5"/></g></svg>';
  var dateLabel = (at) => new Intl.DateTimeFormat("pl", { year: "numeric", month: "short", day: "numeric" }).format(at);
  var decimal = (n, d) => new Intl.NumberFormat("pl", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  function totals(samples, energy) {
    const now = /* @__PURE__ */ new Date();
    const day2 = Math.max(
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
      readLocal("today-reset:" + deviceKey(), 0)
    );
    const month = Math.max(
      new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
      readLocal("month-reset:" + deviceKey(), 0)
    );
    const result = {};
    for (const metric2 of ["cost", "energy"]) result[metric2] = [day2, month, 0].map((start) => series(samples, metric2, now.getTime() - start, now.getTime(), energy).reduce((sum, point) => {
      var _a;
      return sum + ((_a = point.value) != null ? _a : 0);
    }, 0));
    return result;
  }
  var clockLabel = (at) => new Intl.DateTimeFormat("pl", { hour: "2-digit", minute: "2-digit" }).format(at);
  var getAlerts = () => ({ ...defaultAlerts, ...readLocal("alerts:" + deviceKey(), {}) });
  var getHistory = () => demo ? demoHistory : readLocal("history:" + historyKey(), []);
  var getInbox = () => readLocal("inbox:" + deviceKey(), []);
  var getArchives = () => readLocal("archives:" + deviceKey(), []);
  function storeArchive() {
    const snapshot = archiveSeason(getHistory(), { heat: timerValue(state("ht")), filter: timerValue(state("ft")) }, energySettings());
    const stored = saveLocal("archives:" + deviceKey(), [snapshot, ...getArchives()]);
    if (!stored) throw Error("Brak miejsca na archiwum. Liczniki zachowano.");
  }
  function clearLocalHistory() {
    dataRevision++;
    wipeStorage(localStorage, "history");
    demoHistory = [];
    selectedArchive = "";
    archiveMode = false;
    alertBaseline = null;
  }
  function statsResetConfirmation() {
    if (!pendingStatsReset) return "";
    return '<section class="card wipe-confirm" role="alertdialog" aria-labelledby="stats-reset-title">\n  <h2 id="stats-reset-title">'.concat(statsResets[pendingStatsReset], "</h2>\n  <p>").concat(pendingStatsReset === "history" ? "Usunie bie\u017C\u0105ce statystyki i zdarzenia z tej przegl\u0105darki." : "Wyzeruje podsumowanie okresu w tej przegl\u0105darce.", '</p>\n  <div class="row"><button id="stats-reset-cancel">Anuluj</button><button id="stats-reset-confirm">Potwierd\u017A</button></div></section>');
  }
  var testPushKey = null;
  async function readTestPushKey() {
    var _a;
    if (!window.isSecureContext || !((_a = window.crypto) == null ? void 0 : _a.subtle)) return null;
    const values = new URL(location.href).searchParams.getAll("push-key");
    if (values.length !== 1 || !/^[A-Za-z0-9_-]{87}$/.test(values[0])) return null;
    const encoded = values[0].replace(/-/g, "+").replace(/_/g, "/");
    try {
      const raw = atob(encoded + "=");
      if (raw.length !== 65 || raw.charCodeAt(0) !== 4 || btoa(raw) !== encoded + "=") return null;
      const key = Uint8Array.from(raw, (char) => char.charCodeAt(0));
      await window.crypto.subtle.importKey("raw", key, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      return key;
    } catch {
      return null;
    }
  }
  async function subscribeTestPush() {
    var _a;
    if (!("Notification" in window) || Notification.permission !== "granted") {
      throw Error("Najpierw wybierz \u201EZezw\xF3l na systemowe\u201D.");
    }
    const registration = await ((_a = navigator.serviceWorker) == null ? void 0 : _a.getRegistration());
    if (!(registration == null ? void 0 : registration.active)) throw Error("Aplikacja jeszcze si\u0119 uruchamia. Spr\xF3buj ponownie za chwil\u0119.");
    if (!registration.pushManager) throw Error("Ta przegl\u0105darka nie obs\u0142uguje powiadomie\u0144 w tle.");
    try {
      await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: testPushKey });
    } catch (error) {
      if (error.name === "InvalidStateError") throw Error("Ta instalacja korzysta ju\u017C z innego klucza testowego.");
      throw Error("Nie uda\u0142o si\u0119 przygotowa\u0107 powiadomie\u0144 w tle.");
    }
    return "Przegl\u0105darka jest gotowa na pr\xF3bne powiadomienie w tle.";
  }
  async function showSystemNotification(message) {
    if (!window.isSecureContext || !("Notification" in window) || !navigator.serviceWorker) {
      throw Error("Otw\xF3rz demo przez HTTPS w przegl\u0105darce obs\u0142uguj\u0105cej powiadomienia.");
    }
    if (Notification.permission !== "granted") throw Error("Najpierw wybierz \u201EZezw\xF3l na systemowe\u201D.");
    const registration = await navigator.serviceWorker.getRegistration();
    if (!(registration == null ? void 0 : registration.active)) throw Error("Aplikacja jeszcze si\u0119 uruchamia. Spr\xF3buj ponownie za chwil\u0119.");
    await registration.showNotification(alerts[message.type], {
      body: message.body,
      icon: "./assets/icon192.png",
      tag: message.id
    });
  }
  function addAlerts(events) {
    if (!events.length) return;
    const seen = readLocal("seen:" + deviceKey(), []);
    const next = events.filter((event) => !seen.includes(event.id));
    if (!next.length) return;
    saveLocal("seen:" + deviceKey(), [...next.map((event) => event.id), ...seen].slice(0, 200));
    saveLocal("inbox:" + deviceKey(), [...next, ...getInbox()].slice(0, 60));
  }
  function scanAlerts(sample) {
    const result = evaluateAlerts({
      preferences: getAlerts(),
      services: readLocal("services:" + deviceKey(), {}),
      sample,
      target: numberFrom(state("target").temperatureHeat),
      connected: state("water").connected,
      previous: alertBaseline,
      samples: getHistory(),
      energy: energySettings()
    });
    alertBaseline = result.baseline;
    addAlerts(result.events);
  }
  function scanSchedule() {
    if (!getAlerts().schedule) return;
    const now = /* @__PURE__ */ new Date();
    if (now.getMinutes() % 15 !== 0) return;
    const slot = (now.getDay() + 6) % 7 * 96 + now.getHours() * 4 + now.getMinutes() / 15;
    const before = (slot + 671) % 672;
    const entries = [];
    for (const [role, id] of [["u1", mapping.u1], ["u2", mapping.u2]]) {
      const week = scheduleAlerts.get(deviceKey() + ":" + id);
      if (!week) continue;
      const on = (index) => {
        var _a, _b;
        return role === "u1" ? ((_b = (_a = week.programSettings[week.quarters[index]]) == null ? void 0 : _a.setpointTemperatureHeat) != null ? _b : 0) > 20 : week.quarters[index] > 0;
      };
      if (on(before) && !on(slot)) entries.push({
        id: "schedule:" + role + ":" + Math.floor(now.getTime() / 9e5),
        type: "schedule",
        body: role === "u1" ? "Zako\u0144czy\u0142a si\u0119 zaplanowana filtracja." : "Zako\u0144czy\u0142o si\u0119 zaplanowane grzanie.",
        at: now.getTime()
      });
    }
    addAlerts(entries);
  }
  var demoForecast = { temperature: 18, code: 2, wind: 10, day: true, at: 0 };
  var forecast = () => demoForecast;
  var installedMode = () => navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  function updateInstallControls() {
    const status = main.querySelector("#display-state");
    if (!status) return;
    const installed = installedMode();
    const install = main.querySelector("#install-pwa");
    install.hidden = installed || !installPrompt;
    install.parentElement.hidden = install.hidden;
    status.textContent = installed ? "Aplikacja uruchomiona z ikony." : "Aplikacja otwarta w przegl\u0105darce.";
    const appleMobile = "standalone" in navigator || /iPhone|iPad|iPod/.test(navigator.userAgent);
    main.querySelector("#display-help").textContent = installed ? "" : appleMobile ? "W Safari wybierz Udost\u0119pnij \u2192 Dodaj do ekranu pocz\u0105tkowego. W\u0142\u0105cz \u201EOtw\xF3rz jako aplikacj\u0119 internetow\u0105\u201D, je\u015Bli Safari pokazuje t\u0119 opcj\u0119." : !window.isSecureContext ? "Aby uruchamia\u0107 aplikacj\u0119 z ikony, otw\xF3rz wersj\u0119 HTTPS." : install.hidden ? "Aby doda\u0107 ikon\u0119 aplikacji, u\u017Cyj opcji instalacji w menu przegl\u0105darki." : "";
  }
  async function installFromBrowser() {
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
    } catch {
      notice.textContent = "Nie uda\u0142o si\u0119 otworzy\u0107 instalacji.";
    }
    updateInstallControls();
  }
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    updateInstallControls();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    updateInstallControls();
  });
  function render() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
    document.body.dataset.theme = theme;
    document.body.dataset.tab = String(tab);
    document.body.dataset.detail = tab === 0 && activeService ? "service" : "";
    document.body.classList.toggle("schedule-dialog-open", tab === 2 && (!!scheduleEditor || pendingScheduleDelete !== null));
    document.querySelector("#mode").textContent = demo ? "Tryb demo" : "SUPLA \xB7 odczyt";
    document.querySelectorAll("nav button").forEach((b) => {
      const selected = Number(b.dataset.tab) === tab;
      b.setAttribute("aria-pressed", String(selected));
      if (selected) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    main.innerHTML = "<h1>" + names[tab] + "</h1>";
    if (tab === 0) {
      const raw = numberFrom(state("water").temperature);
      const target = numberFrom(state("target").temperatureHeat);
      const style = theme === "light" ? "day" : "night";
      const value = raw === null ? "-" : Math.round(raw) + "\xB0C";
      const online = state("water").connected === true;
      const targetShown = target != null ? target : 20;
      const serviceValues = readLocal("services:" + deviceKey(), {});
      const weather = forecast();
      if (activeService) {
        const [label, defaultDays] = services[activeService];
        const saved = serviceValues[activeService];
        const interval = (_a = saved == null ? void 0 : saved.days) != null ? _a : defaultDays;
        const elapsed = (saved == null ? void 0 : saved.at) ? Math.max(0, Date.now() - saved.at) / 864e5 : null;
        const left = elapsed === null ? null : Math.floor(interval - elapsed);
        const ratio = elapsed === null ? null : 1 - elapsed / interval;
        const percent = ratio === null ? "\u2014" : Math.floor(Math.max(0, ratio) * 10) * 10 + "%";
        main.innerHTML = '<article class="service-screen">\n    <h1><button id="close-service" aria-label="Wr\xF3\u0107">\u2190</button>'.concat(label, '</h1>\n    <p id="service-feedback" role="status">').concat(esc(serviceFeedback), '</p>\n    <div class="detail-gauge">').concat(serviceGauge(activeService, ratio), "<h2>").concat(label, "</h2><strong>").concat(percent, "</strong>\n     <p>").concat(left === null ? "Nie ustawiono" : left < 0 ? "Termin min\u0105\u0142" : left + " dni", '</p></div>\n    <dl class="card"><dt>Dni od ostatniej:</dt><dd>').concat(elapsed === null ? "\u2014" : Math.floor(elapsed), "</dd><dt>Interwa\u0142:</dt><dd>").concat(interval, " dni</dd>\n    <dt>Dni pozosta\u0142e:</dt><dd>").concat(left != null ? left : "\u2014", "</dd><dt>Procent:</dt><dd>").concat(percent, '</dd></dl>\n    <button id="service-interval" class="service-action"><span><strong>Zmie\u0144 interwa\u0142</strong><small>Interwa\u0142 wymiany (1\u201390 dni)</small></span><span>').concat(interval, ' dni <span aria-hidden="true">\u203A</span></span></button>\n    <button id="service-reset" class="service-reset-button">Resetuj dzisiaj</button>\n    ').concat(serviceDialog ? '<div class="service-overlay">\n     <section class="service-dialog" role="'.concat(serviceDialog === "reset" ? "alertdialog" : "dialog", '" aria-modal="true" aria-labelledby="service-dialog-title">\n      <h2 id="service-dialog-title">').concat(serviceDialog === "reset" ? "Resetuj dzisiaj" : "Zmie\u0144 interwa\u0142", "</h2>\n      ").concat(serviceDialog === "reset" ? "<p>Ustawi\u0107 dzisiejsz\u0105 dat\u0119 obs\u0142ugi?</p>" : wheelMarkup("service", Array.from({ length: 90 }, (_, i) => i + 1), "Interwa\u0142 wymiany w dniach", "dni"), '\n      <div class="service-dialog-actions"><button id="service-dialog-cancel">Anuluj</button>\n       <button id="service-dialog-confirm">').concat(serviceDialog === "reset" ? "Resetuj" : "OK", "</button></div>\n     </section></div>") : "", "</article>");
        if (serviceDialog === "interval") setWheel(main.querySelector("[data-wheel=service]"), interval - 1);
        return;
      }
      main.innerHTML += '\n   <div class="home-stack">\n    <div class="hero"><div class="home-status"><div class="home-title">Lay-Z-Spa</div>\n     <span class="connection '.concat(online ? "online" : "offline", '">').concat(online ? "Online" : "Offline", "</span>\n     ").concat(demo ? '<span class="home-demo">Tryb demo</span>' : "", '</div>\n     <div class="hero-actions"><button id="inbox" aria-label="Powiadomienia" aria-expanded="').concat(inbox, '">').concat(bellIcon, "</button>\n     ").concat(weather ? '<span class="weather" title="'.concat(weatherLabel(weather.code, weather.day)).concat(weatherFailure ? " \xB7 ostatni odczyt" : "", '">').concat(weather.code < 2 ? sunIcon : cloudIcon, "\n       ").concat(Math.round(weather.temperature), "\xB0</span>") : "", "</div></div>\n    ").concat(inbox ? '<section class="card"><h2>Powiadomienia</h2><button id="refresh">Od\u015Bwie\u017C stan</button>'.concat(getInbox().length ? "<ul>" + getInbox().map((event) => "<li><strong>" + esc(alerts[event.type]) + "</strong> " + esc(event.body) + " \xB7 " + dateLabel(event.at) + " " + clockLabel(event.at) + "</li>").join("") + "</ul>" : "<p>Brak zdarze\u0144.</p>", "</section>") : "", '\n    <section class="thermostat ').concat(style, '" aria-label="Termostat">\n     ').concat(style === "day" ? lightGauge(value, targetShown) : '<div class="temperatures"><div><span>Aktualna temperatura</span><strong>'.concat(value, '</strong></div>\n     <div><span class="thermometer"><img alt="" src="./assets/layzspa_ic_thermometer.svg"></span><label for="target">Zadana</label><strong><output id="target-value">').concat(targetShown, "</output>\xB0C</strong></div></div>"), '\n     <input id="target" aria-label="Temperatura zadana" type="range" min="20" max="40" value="').concat(targetShown, '" ').concat(available("target"), '>\n    </section>\n    <div class="service-grid">').concat(Object.entries(services).map(([id, [label, interval]]) => {
        var _a2, _b2;
        const saved = serviceValues[id];
        const daysLeft = (saved == null ? void 0 : saved.at) ? (((_a2 = saved.days) != null ? _a2 : interval) * 864e5 - Math.max(0, Date.now() - saved.at)) / 864e5 : null;
        const ratio = daysLeft === null ? null : daysLeft / ((_b2 = saved.days) != null ? _b2 : interval);
        const status = daysLeft === null ? "Nie ustawiono" : Math.max(0, Math.floor(daysLeft)) + " dni";
        return '<button data-service="'.concat(id, '" data-level="').concat(ratio === null ? "unset" : ratio < 0.2 ? "late" : ratio < 0.5 ? "soon" : "fresh", '"\n      ').concat(daysLeft !== null && daysLeft < 0 ? 'aria-label="'.concat(label, ': termin min\u0105\u0142"') : "", ">").concat(serviceGauge(id, ratio), "<span><strong>").concat(label, "</strong><small>").concat(status, "</small></span></button>");
      }).join(""), '</div>\n    <div class="control-grid">').concat(controls.map(([id, label, asset]) => {
        const on = state(id).on === true;
        const status = state(id).on == null ? "Brak po\u0142\u0105czenia" : on ? id === "filter" ? "W\u0142\u0105czona" : "W\u0142\u0105czone" : id === "filter" ? "Wy\u0142\u0105czona" : "Wy\u0142\u0105czone";
        return '<button data-action="'.concat(id, '" data-missing="').concat(state(id).on == null, '" aria-pressed="').concat(on, '" ').concat(available(id), ">").concat(id === "air" ? bubbles : wave, '\n      <span class="control-icon"><img alt="" src="./assets/layzspa_').concat(style, "_").concat(asset, '.png"></span>\n      <span class="control-copy"><strong>').concat(label, "</strong><small>").concat(status, '</small></span>\n      <span class="control-end" aria-hidden="true">').concat(id === "air" ? powerIcon : "\u203A", "</span></button>");
      }).join(""), "</div>\n   </div>");
      paintTarget(main.querySelector("#target"));
    }
    if (tab === 1) {
      main.dataset.statsDetail = String(!!statsDetail);
      const archives = getArchives();
      const archive = archiveMode ? (_b = archives.find((item) => item.id === selectedArchive)) != null ? _b : archives[0] : null;
      const samples = (_c = archive == null ? void 0 : archive.samples) != null ? _c : getHistory();
      const energy = (_d = archive == null ? void 0 : archive.energy) != null ? _d : energySettings();
      if (statsDetail) {
        const now = Date.now(), date = new Date(now);
        const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
        const yesterday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1).getTime();
        const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
        const first = Math.max(midnight, readLocal("today-reset:" + deviceKey(), 0));
        const aggregate = (kind, from, to) => timeBuckets(samples, kind, "hour", from, to, energy).reduce((sum, p) => sum + p.value, 0);
        const as = (n, unit2, digits) => n == null ? "\u2014" : decimal(n, digits) + " " + unit2;
        const metricRows = (rows2) => rows2.map(([label, value]) => "<div><span>" + label + "</span><strong>" + value + "</strong></div>").join("");
        const close = '<button id="stats-back" class="stats-back" aria-label="Wr\xF3\u0107 do statystyk">\u2190</button>';
        main.innerHTML = '<h1 class="stats-detail-title">' + close + details[statsDetail] + "</h1>";
        if (statsDetail === "events") {
          const events = getInbox();
          main.innerHTML += '<section class="card"><h2>Ostatnie zdarzenia</h2>' + (events.length ? "<ul>" + events.map((event) => "<li>" + dateLabel(event.at) + " " + clockLabel(event.at) + " \xB7 " + esc(alerts[event.type]) + " \xB7 " + esc(event.body) + "</li>").join("") + "</ul>" : "<p>Brak zdarze\u0144.</p>") + "</section>";
          return;
        }
        if (statsDetail === "manage") {
          main.innerHTML += '<p>Ka\u017Cda operacja wymaga potwierdzenia. Cena energii pozostaje zapisana.</p>\n     <section class="card data-actions">\n     <button id="stats-reset-today">'.concat(statsResets.today, '</button>\n     <button data-stats-reset="month">').concat(statsResets.month, "</button>\n     ").concat(demo ? '<button id="stats-new-season">Rozpocznij nowy sezon</button>' : "", '\n     <button data-stats-reset="history">').concat(statsResets.history, "</button>\n     </section>").concat(statsResetConfirmation());
          return;
        }
        let rows = [], chart = [], unit = metrics[statsDetail][1], heading = "Wykres", summaryTitle = "Podsumowanie";
        if (statsDetail === "cost") {
          const value = aggregate("cost", first, now), elapsed = Math.max((now - first) / 36e5, 1);
          rows = [
            ["Koszt dzisiaj", as(value, "z\u0142", 2)],
            ["Energia dzisiaj", as(aggregate("energy", first, now), "kWh", 1)],
            ["Koszt \u015Bredni / h", as(value / elapsed, "z\u0142", 2)],
            ["Prognoza do ko\u0144ca dnia", as(value + value / elapsed * (tomorrow - now) / 36e5, "z\u0142", 2)],
            ["Cena energii", as(energy.price, "z\u0142/kWh", 2)]
          ];
          chart = timeBuckets(samples, "cost", "hour", first, now, energy);
          heading = "Koszt godzinowy";
        }
        if (statsDetail === "energy") {
          const daily = timeBuckets(samples, "energy", "day", 0, now, energy);
          rows = [
            ["Energia dzisiaj", as(aggregate("energy", first, now), "kWh", 1)],
            ["Energia wczoraj", as(aggregate("energy", yesterday, midnight - 1), "kWh", 1)],
            ["Energia \u015Brednia", as(daily.length ? daily.reduce((sum, p) => sum + p.value, 0) / daily.length : null, "kWh", 1)],
            ["Szacowany koszt", as(aggregate("cost", first, now), "z\u0142", 2)]
          ];
          chart = timeBuckets(samples, "energy", "hour", first, now, energy);
          heading = "Zu\u017Cycie godzinowe";
        }
        if (statsDetail === "heat" || statsDetail === "filter") {
          const cycles = observedCycles(samples, statsDetail);
          rows = [["Czas pracy", mins(statsDetail === "heat" ? "ht" : "ft")], ["Uruchomienia", (_e = cycles.starts) != null ? _e : "\u2014"], ["\u015Aredni cykl", as(cycles.average, "min", 0)]];
          chart = timeBuckets(samples, statsDetail, "day", 0, now, energy);
          heading = "Minuty / dzie\u0144";
        }
        if (statsDetail === "water") {
          chart = series(samples, "water", ranges[temperatureRange], now, energy);
          const values = chart.map((p) => p.value).filter(Number.isFinite);
          rows = [
            ["Minimum", as(values.length ? Math.min(...values) : null, "\xB0C", 1)],
            ["Maksimum", as(values.length ? Math.max(...values) : null, "\xB0C", 1)],
            ["\u015Arednia", as(values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null, "\xB0C", 1)]
          ];
          summaryTitle = "Statystyki zakresu";
          heading = "Temperatura wody";
          main.innerHTML += '<div class="row range-options" role="group" aria-label="Zakres temperatury">' + Object.keys(ranges).map((range) => '<button type="button" data-range="' + range + '" aria-pressed="' + (temperatureRange === range) + '">' + (range === "24 godz." ? "24 h" : range) + "</button>").join("") + "</div>";
        }
        main.innerHTML += '<p class="stats-meta">'.concat(demo ? "Dane symulowane" : "Dane szacowane na podstawie odczyt\xF3w", '</p>\n    <section class="card stats-totals"><h2>').concat(summaryTitle, "</h2>").concat(metricRows(rows), '</section>\n    <section class="card"><h2>').concat(heading, "</h2>").concat(chartMarkup(chart, unit), "</section>\n    ").concat(statsDetail === "energy" ? '<button id="stats-reset-today">Wyzeruj licznik dzisiaj</button>' : "", "\n    ").concat(statsResetConfirmation());
        return;
      }
      const points = series(samples, metric, ranges[chartRange], (_f = archive == null ? void 0 : archive.endedAt) != null ? _f : Date.now(), energy);
      const summary = totals(samples, energy);
      const totalRows = (values, unit, digits) => ["Dzisiaj", "Miesi\u0105c", "Sezon"].map((label, i) => "<div><span>" + label + "</span><strong>" + decimal(values[i], digits) + " " + unit + "</strong></div>").join("");
      const tileIcons = {
        cost: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h1m10 0h1"/>',
        energy: '<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>',
        heat: '<path d="M12 3c1 4 5 5.5 5 10 0 3-2.2 5-5 5s-5-2-5-5c0-2.4 1.3-4.1 2.5-5.3.2 1.1.6 1.7 1.2 2.3C12 8.6 12.5 6 12 3Z"/><path d="M11 18c-1.6-1.5-.8-3.3 1-4.9 1.8 1.6 2.6 3.4 1 4.9"/>',
        filter: '<path d="M12 3c2.5 4 6 7.7 6 11a6 6 0 0 1-12 0c0-3.3 3.5-7 6-11Z"/><path d="M9 15h6m-5 2h4"/>'
      };
      const statsTile = (id, label, value) => '<button data-metric="'.concat(id, '">\n   <svg class="stats-tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">').concat(tileIcons[id], "</svg>\n   <span>").concat(label, "<strong>").concat(value, "</strong></span></button>");
      main.innerHTML += "\n   ".concat(archiveMode ? '<section class="card"><h2>Archiwum statystyk</h2>\n    '.concat(archive ? '<label for="archive-season">Sezon</label><select id="archive-season">\n    '.concat(archives.map((item) => '<option value="' + esc(item.id) + '">' + dateLabel(item.startedAt) + " \u2013 " + dateLabel(item.endedAt) + " \xB7 " + clockLabel(item.endedAt) + "</option>").join(""), "</select>\n    <p>Grzanie: ").concat((_g = archive.heat) != null ? _g : "\u2014", " min \xB7 filtracja: ").concat((_h = archive.filter) != null ? _h : "\u2014", " min</p>") : "<p>Brak zapisanych sezon\xF3w.</p>", "\n   </section>") : '\n   <div class="stats-meta"><span>Sezon '.concat((/* @__PURE__ */ new Date()).getFullYear(), '</span><span>Dane szacowane</span></div>\n   <div class="stats-overview">\n    ').concat(statsTile("cost", "Koszt dzisiaj", decimal(summary.cost[0], 2) + " z\u0142"), "\n    ").concat(statsTile("energy", "Energia dzisiaj", decimal(summary.energy[0], 1) + " kWh"), "\n    ").concat(statsTile("heat", "Czas grzania", mins("ht")), "\n    ").concat(statsTile("filter", "Czas filtracji", mins("ft")), '</div>\n   <section class="card stats-totals"><h2>Koszty</h2>').concat(totalRows(summary.cost, "z\u0142", 2), '</section>\n   <section class="card stats-totals"><h2>Zu\u017Cycie energii</h2>').concat(totalRows(summary.energy, "kWh", 1), '</section>\n   <section class="card stats-totals"><h2>Praca urz\u0105dzenia</h2>\n    <button type="button" class="stats-runtime-row" data-metric="heat"><span>Grza\u0142ka</span><strong>').concat(mins("ht"), '</strong></button>\n    <button type="button" class="stats-runtime-row" data-metric="filter"><span>Filtracja</span><strong>').concat(mins("ft"), '</strong></button></section>\n   <div class="stats-primary-actions">\n    <button data-metric="events">Historia zdarze\u0144</button>\n    <button data-metric="manage">Zarz\u0105dzanie statystykami</button>\n   </div>\n   <div class="row"><button id="refresh">Od\u015Bwie\u017C</button>\n   ').concat(demo ? '<button id="reset" '.concat(available("reset"), ">Nowy sezon</button>") : '<button id="archive-only" '.concat(device ? "" : "disabled", ">Zapisz w archiwum</button>"), '\n   <button data-metric="water">Temperatura</button></div>\n   ').concat(resetOptions ? '<section class="card"><h2>Nowy sezon demo</h2><p>Czy zapisa\u0107 odczyty i liczniki przed rozpocz\u0119ciem sezonu?</p>\n   <div class="row"><button id="reset-save">Zapisz i rozpocznij</button><button id="reset-skip">Rozpocznij bez zapisu</button>\n   <button id="reset-cancel">Anuluj</button></div></section>' : ""), '\n   <div class="row"><button id="archive-toggle" aria-pressed="').concat(archiveMode, '">').concat(archiveMode ? "Wr\xF3\u0107 do sezonu" : "Archiwum statystyk", "</button></div>\n   ").concat(archiveMode && !archive ? "" : '<section id="stats-chart" class="card"><div class="selection-grid"><label>Wykres <select id="metric">'.concat(Object.entries(metrics).map(([k, [label]]) => '<option value="' + k + '">' + label + "</option>").join(""), '</select></label>\n   <label>Zakres <select id="range">').concat(Object.keys(ranges).map((k) => '<option value="' + k + '">' + (k === "24 godz." ? "24 h" : k) + "</option>").join(""), "</select></label>\n   </div>\n   ").concat(chartMarkup(points, metrics[metric][1]), "\n   <p>").concat(archive ? "Zapis sezonu." : demo ? "Dane symulowane." : "Historia odczyt\xF3w tego urz\u0105dzenia w tej przegl\u0105darce.", "\n   ").concat(["energy", "cost"].includes(metric) ? "Szacunek z przyrostu licznik\xF3w czasu pracy." : "", "</p></section>"));
      if (archive) main.querySelector("#archive-season").value = archive.id;
      if (main.querySelector("#metric")) main.querySelector("#metric").value = metric;
      if (main.querySelector("#range")) main.querySelector("#range").value = chartRange;
    }
    if (tab === 2) {
      const canEdit = demo && (schedule == null ? void 0 : schedule.weeks.u1) && (schedule == null ? void 0 : schedule.weeks.u2);
      const enabled = demoScheduleEnabled();
      const preferences = getAlerts();
      const scheduleOption = (id, title, caption, icon) => '<label class="schedule-option">'.concat(icon, "\n    <span><strong>").concat(title, "</strong><small>").concat(caption, '</small></span>\n    <input class="schedule-switch" type="checkbox" role="switch" data-schedule-alert="').concat(id, '" ').concat(preferences[id] ? "checked" : "", "></label>");
      main.innerHTML = '\n   <div class="schedule-screen-brand">Lay-Z-Spa</div>\n   <div class="schedule-navbar"><button type="button" id="schedule-back" aria-label="Wstecz">\u2190</button><h1>Harmonogram</h1>\n    <button id="retry-schedule" type="button" aria-label="Od\u015Bwie\u017C">\u27F3</button></div>\n   <div class="schedule-sync">'.concat(schedule ? "<span>".concat(demo ? "Dane demonstracyjne" : "SUPLA \xB7 odczyt", "</span><span>Sync ").concat(new Intl.DateTimeFormat("pl", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(schedule.at), "</span>") : "", "</div>\n   ").concat(!schedule ? '<p role="status">Wczytywanie harmonogramu\u2026</p>' : "", "\n   ").concat((schedule == null ? void 0 : schedule.failed) || (schedule == null ? void 0 : schedule.missing) ? '<section class="card"><p>'.concat(schedule.failed ? "Nie uda\u0142o si\u0119 odczyta\u0107 ca\u0142ego tygodnia." : "Przypisz kana\u0142y harmonogramu w Ustawieniach.", "</p></section>") : "", '\n   <label class="schedule-master"><strong>W\u0142\u0105cz harmonogram</strong><input id="schedule-master" class="schedule-switch" type="checkbox" role="switch"\n    ').concat(demo && enabled ? "checked" : "", " ").concat(canEdit ? "" : "disabled", "></label>\n   ").concat(canEdit ? '<button id="schedule-add"><span aria-hidden="true">\uFF0B</span> Dodaj harmonogram</button>' : "", "\n   ").concat((schedule == null ? void 0 : schedule.rules.length) ? '<ul class="schedule-list">'.concat(schedule.rules.map((w, i) => {
        var _a2;
        return '<li class="card" '.concat(canEdit ? 'data-schedule-row="' + i + '"' : "", '>\n    <div class="schedule-card-heading"><h2>').concat(w.type === "u2" ? "Grzanie" : "Filtracja", "</h2>\n    ").concat(canEdit ? '<button data-edit="'.concat(i, '" aria-label="Edytuj">').concat(editIcon, '</button><button data-remove="').concat(i, '" aria-label="Usu\u0144">').concat(deleteIcon, "</button>") : "", "</div>\n    <strong>").concat(clock(w.start), " \u2192 ").concat(clock(w.end), "</strong>").concat(w.type === "u2" ? '<div class="schedule-heat">'.concat(w.temp, "\xB0C").concat(demo ? " \xB7 filtracja po grzaniu: " + ((_a2 = w.after) != null ? _a2 : 0) + " min" : "", "</div>") : "", '\n    <div class="schedule-day">').concat(w.days.map((day2) => ["Pn", "Wt", "\u015Ar", "Cz", "Pt", "So", "Nd"][day2]).join(" \xB7 "), "</div></li>");
      }).join(""), "</ul>") : schedule && !schedule.failed && !schedule.missing ? '<p class="schedule-empty">Brak zaplanowanych harmonogram\xF3w.</p>' : "", '\n   <section class="schedule-options"><h2>Dodatkowe opcje</h2>\n    ').concat(scheduleOption("target", "Powiadomienie po osi\u0105gni\u0119ciu temperatury", "Alert gdy woda osi\u0105gnie zadan\u0105 temperatur\u0119", bellIcon), "\n    ").concat(scheduleOption("schedule", "Powiadomienie o zako\u0144czeniu pracy", "Alert po zako\u0144czeniu przedzia\u0142u czasowego", scheduleClockIcon), "\n   </section>\n   ").concat(canEdit && enabled && schedule.rules.some((w) => w.type === "u2" && w.after > 0) ? '<details class="card schedule-effective"><summary>Wynikowy tydzie\u0144 filtracji</summary>\n    <ul class="effective-schedule">'.concat(groupSchedule(decodeWeek(schedule.weeks.u1, "u1")).map((w) => "<li>".concat(clock(w.start), " \u2192 ").concat(clock(w.end), " \xB7 ").concat(w.days.map((day2) => days[day2]).join(", "), "</li>")).join("") || "<li>Brak przedzia\u0142\xF3w.</li>", "</ul></details>") : "");
      if (canEdit && scheduleEditor) main.innerHTML += '\n    <div class="schedule-overlay">\n     <form id="window" class="schedule-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-dialog-title">\n      <div class="schedule-dialog-content">\n       <h2 id="schedule-dialog-title" tabindex="-1">'.concat(scheduleEditor.index < 0 ? "Nowy harmonogram" : "Edycja harmonogramu", '</h2>\n       <p>Wybierz funkcj\u0119, godziny oraz dni tygodnia.</p>\n       <input type="hidden" name="start"><input type="hidden" name="end">\n       <div class="selection-grid schedule-times">\n        <button type="button" data-pick-time="start"><span>W\u0142\u0105czenie</span><strong></strong></button>\n        <button type="button" data-pick-time="end"><span>Wy\u0142\u0105czenie</span><strong></strong></button>\n       </div>\n       <fieldset class="schedule-choice"><legend>Funkcja</legend>\n        <label><input type="radio" name="type" value="u1"><span>Filtracja</span></label>\n        <label><input type="radio" name="type" value="u2"><span>Grzanie</span></label>\n       </fieldset>\n       <fieldset class="schedule-heat-editor" id="heating-fields"><legend>Temperatura (20\u201340\xB0C)</legend>\n        <input type="hidden" name="temp"><div class="schedule-stepper">\n         <button type="button" data-temperature-step="-1" aria-label="Zmniejsz temperatur\u0119">\u2212</button>\n         <output name="tempText"></output><button type="button" data-temperature-step="1" aria-label="Zwi\u0119ksz temperatur\u0119">+</button></div>\n        <fieldset class="schedule-chips schedule-tail"><legend>Filtracja po zako\u0144czeniu grzania (min)</legend>\n         ').concat([0, 15, 30, 45, 60].map((n) => '<label><input type="radio" name="after" value="'.concat(n, '"><span>').concat(n, "</span></label>")).join(""), '</fieldset>\n        <p id="schedule-tail-caption"></p>\n       </fieldset>\n       <fieldset class="days-picker schedule-chips"><legend>Dni tygodnia</legend>').concat(days.map((d, i) => '<label><input type="checkbox" name="day" value="'.concat(i, '" aria-label="').concat(d, '"><span>').concat(["Pn", "Wt", "\u015Ar", "Cz", "Pt", "So", "Nd"][i], "</span></label>")).join(""), '</fieldset>\n       <p id="schedule-editor-error" role="alert">').concat(esc((_i = scheduleEditor.error) != null ? _i : ""), '</p>\n      </div>\n      <div class="schedule-dialog-actions"><button id="schedule-cancel" type="button">Anuluj</button><button type="submit">Zapisz</button></div>\n      <div class="time-picker" hidden><div class="schedule-dialog time-picker-card" role="dialog" aria-modal="true" aria-labelledby="schedule-time-title">\n       <h3 id="schedule-time-title"></h3><div class="wheel-pair">\n       ').concat(wheelMarkup("hour", Array.from({ length: 25 }, (_, hour) => hour), "Godzina"), '\n       <b aria-hidden="true">:</b>').concat(wheelMarkup("quarter", [0, 15, 30, 45], "Minuty"), '\n       </div><p role="status"></p><div class="schedule-dialog-actions"><button type="button" id="time-cancel">Anuluj</button><button type="button" id="time-save">OK</button></div>\n      </div></div>\n     </form>\n    </div>');
      if (pendingScheduleDelete !== null) {
        const rule = schedule.rules[pendingScheduleDelete];
        main.innerHTML += '<div class="schedule-overlay schedule-confirm-overlay">\n    <section class="schedule-dialog" role="alertdialog" aria-modal="true" aria-labelledby="schedule-delete-title" aria-describedby="schedule-delete-summary">\n      <h2 id="schedule-delete-title">Usun\u0105\u0107 harmonogram?</h2>\n      <p id="schedule-delete-summary">'.concat(rule.type === "u2" ? "Grzanie" : "Filtracja", "<br>\n       ").concat(clock(rule.start), " \u2192 ").concat(clock(rule.end), "<br>\n       ").concat(rule.days.map((day2) => ["Pn", "Wt", "\u015Ar", "Cz", "Pt", "So", "Nd"][day2]).join(" \xB7 "), '</p>\n      <div class="schedule-dialog-actions"><button id="schedule-delete-cancel" type="button">Anuluj</button>\n       <button id="schedule-delete-confirm" type="button">Usu\u0144</button></div>\n    </section>\n   </div>');
      }
      if (scheduleEditor == null ? void 0 : scheduleEditor.confirmDiscard) {
        main.innerHTML += '<div class="schedule-overlay schedule-confirm-overlay">\n    <section class="schedule-dialog" role="alertdialog" aria-modal="true" aria-labelledby="schedule-discard-title" aria-describedby="schedule-discard-question">\n     <h2 id="schedule-discard-title">Niezapisane zmiany</h2>\n     <p id="schedule-discard-question">Odrzuci\u0107 niezapisane zmiany?</p>\n     <div class="schedule-dialog-actions"><button id="schedule-keep-editing" type="button">Wr\xF3\u0107</button>\n      <button id="schedule-discard" type="button">Odrzu\u0107</button></div>\n    </section>\n   </div>';
      }
    }
    if (tab === 3) {
      const energy = energySettings();
      const preferences = getAlerts();
      const section = (key, title, caption, html) => '<details class="settings-section" data-section="'.concat(key, '" ').concat(openSettings.has(key) ? "open" : "", ">\n  <summary><strong>").concat(title, "</strong><small>").concat(caption, '</small></summary><div class="settings-content">').concat(html, "</div></details>");
      main.innerHTML += '<p class="settings-lead">Konto, lokalizacja, aplikacja i dane</p>' + section("map", "Mapowanie i diagnostyka kana\u0142\xF3w", "Symulowane kana\u0142y urz\u0105dzenia", mappingControls()) + section("app", "Aplikacja", "Motyw i koszty energii", '\n   <fieldset class="theme-choices"><legend>Motyw aplikacji</legend>\n    '.concat([["light", "Jasny"], ["night", "Nocny"]].map(([value, label]) => '<button type="button" data-theme-option="'.concat(value, '" aria-pressed="').concat(theme === value, '">').concat(label, "</button>")).join(""), '\n   </fieldset>\n   <section class="display-settings" aria-labelledby="display-heading">\n    <h3 id="display-heading">Instalacja</h3>\n    <p id="display-state" role="status"></p>\n    <div class="row" hidden><button id="install-pwa" type="button" hidden>Dodaj ikon\u0119 aplikacji</button></div>\n    <p id="display-help"></p>\n   </section>\n   <h3>Energia i koszty</h3>\n   <p>Aktualna cena <strong id="current-energy-price">').concat(decimal(energy.price, 2), ' z\u0142/kWh</strong></p>\n   <form id="energy-price"><label>Cena za 1 kWh (z\u0142) <input name="price" inputmode="decimal" value="').concat(String(energy.price).replace(".", ","), '" required></label>\n   <button>Zapisz cen\u0119 energii</button></form>\n   <form id="energy-settings">\n   <label>Moc grza\u0142ki (W) <input type="number" name="heat" min="0" max="10000" value="').concat(energy.heat, '" required></label>\n   <label>Moc filtracji (W) <input type="number" name="filter" min="0" max="10000" value="').concat(energy.filter, '" required></label>\n   <label>Moc AirJet (W) <input type="number" name="air" min="0" max="10000" value="').concat(energy.air, '" required></label>\n   <button>Zapisz moce urz\u0105dze\u0144</button></form>')) + section("alerts", "Powiadomienia", "Alerty w aplikacji i przegl\u0105darce", "\n   <p>Powiadomienia systemowe: ".concat(window.isSecureContext && "Notification" in window ? (_j = { granted: "w\u0142\u0105czone", denied: "zablokowane", default: "wymagaj\u0105 zgody" }[Notification.permission]) != null ? _j : "wymagaj\u0105 zgody" : "wymagaj\u0105 obs\u0142ugiwanej przegl\u0105darki i bezpiecznego po\u0142\u0105czenia", "</p>\n   ").concat(Object.entries(alerts).filter(([id]) => id !== "schedule").map(([id, label]) => '<label class="settings-switch-row"><span>'.concat(label, '</span>\n     <input type="checkbox" role="switch" data-setting-alert="').concat(id, '" ').concat(preferences[id] ? "checked" : "", "></label>")).join(""), '\n   <form id="alert-settings">\n   <label>Miesi\u0119czny limit koszt\xF3w (z\u0142) <input name="limit" inputmode="decimal" value="').concat(String(preferences.limit).replace(".", ","), '" required></label>\n   <div class="row"><button>Zapisz limit koszt\xF3w</button>\n   ').concat(window.isSecureContext && "Notification" in window ? '<button id="enable-notifications" type="button">Zezw\xF3l na systemowe</button>' : "", '</div>\n   <p>Alerty demo pojawiaj\u0105 si\u0119 w dzwonku. Przycisk poni\u017Cej sprawdza powiadomienie systemowe.</p></form>\n   <button id="send-test-notification" type="button">Wy\u015Blij pr\xF3bne powiadomienie</button>\n   <p id="test-notification-status" role="status" aria-live="polite"></p>\n   ').concat(testPushKey ? '<button id="subscribe-test-push" type="button">W\u0142\u0105cz pr\xF3bne powiadomienia w tle</button>' : "")) + section("memory", "Dane i pami\u0119\u0107", "Ka\u017Cda operacja usuwania wymaga potwierdzenia", '\n  <div class="data-actions">'.concat(Object.entries(storageActions).filter(([id]) => id !== "login").map(([id, [label]]) => '<button data-wipe="' + id + '">' + label + "</button>").join(""), "</div>\n  ").concat(pendingWipe ? '<section class="wipe-confirm" role="alertdialog" aria-labelledby="wipe-title" aria-describedby="wipe-description">\n   <h3 id="wipe-title">'.concat(storageActions[pendingWipe][0], '</h3><p id="wipe-description">').concat(storageActions[pendingWipe][1], '</p>\n   <div class="row"><button id="wipe-cancel">Anuluj</button><button id="wipe-confirm">Potwierd\u017A</button></div></section>') : "")) + section("info", "Informacje", "Wersja aplikacji", "<p>Lay-Z-Spa PWA \xB7 demo powiadomie\u0144</p>");
      updateInstallControls();
    }
    if (tab === 2) {
      const form = main.querySelector("#window");
      if (form) {
        const w = scheduleEditor.draft;
        for (const key of ["type", "start", "end", "temp", "after"]) form.elements[key].value = (_k = w[key]) != null ? _k : 0;
        for (const checkbox of form.querySelectorAll("[name=day]")) checkbox.checked = w.days.includes(Number(checkbox.value));
        for (const name of ["start", "end"]) form.querySelector('[data-pick-time="' + name + '"] strong').textContent = clock(w[name]);
        updateScheduleFields(form);
      }
    }
  }
  async function load(reset = false, initialChannels = null) {
    const revision = dataRevision;
    const list = initialChannels != null ? initialChannels : await api().list();
    if (revision !== dataRevision) return;
    channels = list;
    const ids = [...new Set(list.map(deviceId).filter((id) => Number.isSafeInteger(Number(id)) && Number(id) > 0).map(String))];
    if (reset || !ids.includes(device)) device = !deviceDetached && ids.length === 1 ? ids[0] : "";
    applyMapping();
    if (device) {
      const sample = {
        at: Date.now(),
        water: numberFrom(state("water").temperature),
        heat: timerValue(state("ht")),
        filter: timerValue(state("ft")),
        heatOn: state("heat").on,
        filterOn: state("filter").on,
        energy: energySettings()
      };
      if (demo) demoHistory = record(demoHistory, sample);
      else if ([sample.water, sample.heat, sample.filter].some((value) => value !== null)) {
        const key = "history:" + historyKey();
        saveLocal(key, record(readLocal(key, []), sample));
      }
      scanAlerts(sample);
    }
  }
  function renderChoice(element) {
    var _a;
    const { id, dataset } = element;
    render();
    const replacement = id ? document.getElementById(id) : main.querySelector('[data-map="' + dataset.map + '"]');
    (_a = replacement != null ? replacement : main.querySelector("#archive-toggle")) == null ? void 0 : _a.focus();
  }
  function clearViews() {
    resetSchedule();
    mappingDraft = null;
    alertBaseline = null;
    archiveMode = false;
    selectedArchive = "";
    resetOptions = false;
    inbox = false;
  }
  async function run(operation) {
    var _a;
    if (busy) return;
    busy = true;
    notice.textContent = "Prosz\u0119 czeka\u0107\u2026";
    try {
      notice.textContent = (_a = await operation()) != null ? _a : "";
    } catch (error) {
      if (tab === 2 && scheduleEditor) scheduleEditor.error = error.message;
      else notice.textContent = error.message;
    } finally {
      busy = false;
      render();
    }
  }
  function navigate(next, detail = null) {
    if (next === tab && detail === (activeService != null ? activeService : statsDetail)) return;
    if (!activeService && !statsDetail) tabScroll[tab] = window.scrollY;
    const address = "#" + routes[next] + (detail ? "/" + detail : "");
    history.pushState({ tab: next, detail }, "", address);
    tab = next;
    activeService = next === 0 ? detail : null;
    statsDetail = next === 1 ? detail : null;
    serviceDialog = null;
    arcDrag = null;
    clearServiceFeedback();
    pendingWipe = null;
    pendingStatsReset = null;
    inbox = false;
    notice.textContent = "";
    render();
    window.scrollTo(0, detail ? 0 : tabScroll[tab]);
    if (tab === 2 && !scheduleEditor) run(loadSchedules);
  }
  function readRoute() {
    const [route, service] = location.hash.slice(1).split("/");
    const next = routes.indexOf(route);
    const scheduleForm = tab === 2 && next !== 2 && scheduleEditor ? main.querySelector("#window") : null;
    if (scheduleForm) scheduleEditor.draft = readScheduleDraft(scheduleForm);
    if (!activeService && !statsDetail) tabScroll[tab] = window.scrollY;
    tab = next < 0 ? 0 : next;
    activeService = tab === 0 && Object.prototype.hasOwnProperty.call(services, service) ? service : null;
    serviceDialog = null;
    arcDrag = null;
    clearServiceFeedback();
    statsDetail = tab === 1 && Object.prototype.hasOwnProperty.call(details, service) ? service : null;
    pendingWipe = null;
    pendingStatsReset = null;
    inbox = false;
    notice.textContent = "";
    render();
    window.scrollTo(0, activeService || statsDetail ? 0 : tabScroll[tab]);
    if (tab === 2 && channels.length && !scheduleEditor) run(loadSchedules);
  }
  function clearServiceFeedback() {
    clearTimeout(serviceFeedbackTimer);
    serviceFeedbackTimer = null;
    serviceFeedback = "";
    const status = main.querySelector("#service-feedback");
    if (status) status.textContent = "";
  }
  function showServiceFeedback(message, temporary) {
    clearServiceFeedback();
    serviceFeedback = message;
    const status = main.querySelector("#service-feedback");
    if (status) status.textContent = message;
    if (temporary) serviceFeedbackTimer = setTimeout(clearServiceFeedback, 3e3);
  }
  window.addEventListener("hashchange", readRoute);
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  document.querySelector("nav").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tab]");
    if (busy || !button || tab === 2 && (scheduleEditor || pendingScheduleDelete !== null)) return;
    navigate(Number(button.dataset.tab));
  });
  main.addEventListener("input", (event) => {
    if (event.target.id === "target") paintTarget(event.target);
  });
  function moveArc(event) {
    const svg = arcDrag.path.ownerSVGElement;
    const transform = svg.getScreenCTM();
    if (!transform) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(transform.inverse());
    const slider = main.querySelector("#target");
    slider.value = thermostatArcValue(local.x, local.y);
    paintTarget(slider);
  }
  main.addEventListener("pointerdown", (event) => {
    const path = event.target.closest(".arc-hit");
    const slider = main.querySelector("#target");
    if (!path || !slider || slider.disabled || busy || arcDrag || event.button !== 0) return;
    event.preventDefault();
    arcDrag = { id: event.pointerId, path, original: slider.value };
    path.setPointerCapture(event.pointerId);
    moveArc(event);
  });
  main.addEventListener("pointermove", (event) => {
    if ((arcDrag == null ? void 0 : arcDrag.id) === event.pointerId) moveArc(event);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) main.addEventListener(name, (event) => {
    if ((arcDrag == null ? void 0 : arcDrag.id) !== event.pointerId) return;
    const slider = main.querySelector("#target");
    const { original } = arcDrag;
    if (name === "pointerup") moveArc(event);
    arcDrag = null;
    if (!slider) return;
    if (name !== "pointerup") {
      slider.value = original;
      paintTarget(slider);
    } else if (slider.value !== original) slider.dispatchEvent(new Event("change", { bubbles: true }));
  });
  main.addEventListener("change", (event) => {
    var _a, _b, _c;
    if (busy) return;
    if (event.target.id === "target" && demo) {
      const temperature = Number(event.target.value);
      run(async () => {
        await mock.action(mapping.target, { action: "HVAC_SET_TEMPERATURE", temperature });
        await load();
      });
    }
    if (event.target.id === "device") {
      const selected = event.target.value;
      mappingDraft = { device: selected, overrides: checkedOverrides(selected, readLocal(mappingKey(selected), {})) };
      renderMapping(event.target);
    }
    if (event.target.id === "metric") {
      metric = event.target.value;
      renderChoice(event.target);
    }
    if (event.target.id === "range") {
      chartRange = event.target.value;
      renderChoice(event.target);
    }
    if (event.target.id === "archive-season") {
      selectedArchive = event.target.value;
      renderChoice(event.target);
    }
    if (((_a = event.target.form) == null ? void 0 : _a.id) === "window") {
      if (event.target.name === "type" || event.target.name === "after") updateScheduleFields(event.target.form);
      if (["type", "after", "day"].includes(event.target.name)) markScheduleDirty(event.target.form);
    }
    if (event.target.id === "schedule-master" && demo && schedule) {
      const enabled = event.target.checked;
      run(async () => {
        await saveScheduleRules(schedule.rules, enabled);
        demoEnabledOverride = enabled;
        saveLocal("schedule-enabled:demo", enabled);
        return enabled ? "W\u0142\u0105czono harmonogram demo." : "Wstrzymano harmonogram demo.";
      });
    }
    const scheduleAlert = event.target.dataset.scheduleAlert;
    if (scheduleAlert) saveLocal("alerts:" + deviceKey(), { ...getAlerts(), [scheduleAlert]: event.target.checked });
    const settingsAlert = event.target.dataset.settingAlert;
    if (settingsAlert && !saveLocal("alerts:" + deviceKey(), { ...getAlerts(), [settingsAlert]: event.target.checked })) {
      event.target.checked = !event.target.checked;
      notice.textContent = "Nie zapisano ustawie\u0144 powiadomie\u0144.";
    }
    const role = event.target.dataset.map;
    if (role) {
      const selected = (_b = mappingDraft == null ? void 0 : mappingDraft.device) != null ? _b : device;
      const overrides = { ...(_c = mappingDraft == null ? void 0 : mappingDraft.overrides) != null ? _c : manual };
      const chosen = event.target.value;
      if (chosen === "auto") delete overrides[role];
      else overrides[role] = chosen === "none" ? null : Number(chosen);
      mappingDraft = { device: selected, overrides: checkedOverrides(selected, overrides) };
      renderMapping(event.target);
    }
  });
  main.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.target);
    if (event.target.id === "alert-settings") {
      const limit = numberFrom(data.get("limit"));
      if (limit === null || limit < 0 || limit > 1e5) {
        notice.textContent = "Podaj limit koszt\xF3w mi\u0119dzy 0 a 100 000 z\u0142.";
        return;
      }
      notice.textContent = saveLocal("alerts:" + deviceKey(), { ...getAlerts(), limit }) ? "Limit koszt\xF3w zapisany." : "Nie zapisano limitu koszt\xF3w.";
      return;
    }
    if (event.target.id === "energy-price") {
      const price = numberFrom(data.get("price"));
      if (price === null || price < 0 || price > 100) {
        notice.textContent = "Podaj cen\u0119 mi\u0119dzy 0 a 100 z\u0142/kWh.";
        return;
      }
      if (!saveLocal("energy", { ...energySettings(), price })) {
        notice.textContent = "Nie zapisano ceny energii.";
        return;
      }
      main.querySelector("#current-energy-price").textContent = decimal(price, 2) + " z\u0142/kWh";
      notice.textContent = "Cena energii zapisana.";
      return;
    }
    if (event.target.id === "energy-settings") {
      const heat = numberFrom(data.get("heat")), filter = numberFrom(data.get("filter")), air = numberFrom(data.get("air"));
      if ([heat, filter, air].some((value) => !Number.isInteger(value) || value < 0 || value > 1e4)) {
        notice.textContent = "Podaj ca\u0142kowite warto\u015Bci mocy od 0 do 10 000 W.";
        return;
      }
      notice.textContent = saveLocal("energy", { ...energySettings(), heat, filter, air }) ? "Ustawienia mocy zapisane." : "Nie zapisano ustawie\u0144 mocy.";
      return;
    }
    if (event.target.id === "window" && demo && scheduleEditor) {
      const w = readScheduleDraft(event.target);
      const { index } = scheduleEditor, rules = schedule.rules.slice();
      const error = main.querySelector("#schedule-editor-error");
      if (!w.days.length) {
        error.textContent = "Wybierz co najmniej jeden dzie\u0144 tygodnia.";
        return;
      }
      if (w.start >= w.end) {
        error.textContent = "Harmonogram przez p\xF3\u0142noc nie jest obs\u0142ugiwany w tym widoku. Ustaw wy\u0142\u0105czenie p\xF3\u017Aniej tego samego dnia.";
        return;
      }
      if (rules.some((rule, i) => i !== index && rule.type === w.type && rule.days.some((day2) => w.days.includes(day2)))) {
        error.textContent = "Wybrane dni maj\u0105 ju\u017C inny harmonogram tej samej funkcji.";
        return;
      }
      scheduleEditor.draft = w;
      const storedRule = w.type === "u1" ? { ...w, temp: 21, after: 0 } : w;
      if (index < 0) rules.push(storedRule);
      else rules[index] = storedRule;
      run(() => saveScheduleRules(rules));
    }
  });
  main.addEventListener("click", (event) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o, _p, _q, _r, _s;
    const option = event.target.closest("[data-wheel-value]");
    if (option) {
      setWheel(option.closest("[data-wheel]"), Number(option.dataset.wheelValue));
      return;
    }
    const summary = event.target.closest("summary");
    if (summary == null ? void 0 : summary.parentElement.dataset.section) {
      const { section } = summary.parentElement.dataset;
      if (summary.parentElement.open) openSettings.delete(section);
      else openSettings.add(section);
    }
    const button = event.target.closest("button");
    if (!button && demo && tab === 2 && !busy) {
      if (event.target.matches(".schedule-confirm-overlay")) {
        if (pendingScheduleDelete !== null) dismissScheduleDelete();
        else (_a = main.querySelector("#schedule-keep-editing")) == null ? void 0 : _a.click();
        return;
      }
      if (event.target.matches(".time-picker:not([hidden])")) {
        finishScheduleTime(false);
        return;
      }
      if (event.target.matches(".schedule-overlay") && scheduleEditor) {
        cancelScheduleEditor();
        return;
      }
      const row = event.target.closest("[data-schedule-row]");
      if (row && !scheduleEditor && pendingScheduleDelete === null) openScheduleEditor(Number(row.dataset.scheduleRow));
    }
    if (!button || busy || button.disabled) return;
    const { id, dataset } = button;
    if (id === "install-pwa" && installPrompt) installFromBrowser();
    if (dataset.themeOption) {
      if (saveLocal("theme", dataset.themeOption)) {
        theme = dataset.themeOption;
        document.body.dataset.theme = theme;
        for (const option2 of main.querySelectorAll("[data-theme-option]")) {
          option2.setAttribute("aria-pressed", String(option2.dataset.themeOption === theme));
        }
      } else notice.textContent = "Nie zapisano motywu.";
    }
    if (id === "mapping-auto") {
      mappingDraft = { device: (_b = mappingDraft == null ? void 0 : mappingDraft.device) != null ? _b : device, overrides: {} };
      renderMapping(button);
    }
    if (id === "mapping-cancel") {
      mappingDraft = null;
      notice.textContent = "Anulowano zmiany mapowania.";
      renderMapping(main.querySelector("#device"));
    }
    if (id === "mapping-save" && mappingDraft) {
      const { device: selected, overrides } = mappingDraft;
      const valid = checkedOverrides(selected, overrides);
      if (selected && !channels.some((channel) => String(deviceId(channel)) === selected) || Object.keys(valid).length !== Object.keys(overrides).length) {
        notice.textContent = "Lista kana\u0142\xF3w si\u0119 zmieni\u0142a. Sprawd\u017A przypisania.";
        return;
      }
      if (selected && !saveLocal(mappingKey(selected), valid)) {
        notice.textContent = "Nie zapisano mapowania.";
        return;
      }
      device = selected;
      deviceDetached = !selected;
      applyMapping();
      clearViews();
      notice.textContent = "Mapowanie zapisane.";
      render();
      (_c = main.querySelector("#device")) == null ? void 0 : _c.focus();
    }
    if (dataset.wipe && Object.prototype.hasOwnProperty.call(storageActions, dataset.wipe)) {
      pendingWipe = dataset.wipe;
      openSettings.add("memory");
      render();
      main.querySelector("#wipe-cancel").focus();
    }
    if (id === "wipe-cancel") {
      const action = pendingWipe;
      pendingWipe = null;
      render();
      (_d = main.querySelector('[data-wipe="' + action + '"]')) == null ? void 0 : _d.focus();
    }
    if (id === "wipe-confirm" && pendingWipe) run(async () => {
      const action = pendingWipe;
      pendingWipe = null;
      dataRevision++;
      if (action === "history") {
        clearLocalHistory();
        return "Wyczyszczono lokaln\u0105 histori\u0119.";
      }
      wipeStorage(localStorage, action);
      token = "";
      issuer = "";
      demo = true;
      deviceDetached = false;
      editSupla = true;
      suplaFeedback = "";
      disconnectPrompt = false;
      suplaServer = "";
      clearViews();
      localStorage.removeItem("layzspa-pages-test:supla-server");
      if (action === "factory") {
        demoHistory = [];
        demoSchedules.clear();
        scheduleAlerts.clear();
        demoEnabledOverride = null;
        mock = createApi(mockTransport());
        theme = "night";
        activeService = null;
        openSettings.clear();
      }
      await load(true);
      return action === "factory" ? "Przywr\xF3cono ustawienia pocz\u0105tkowe." : "Wyczyszczono dane logowania.";
    });
    if (dataset.metric) navigate(1, dataset.metric);
    if (dataset.range && Object.prototype.hasOwnProperty.call(ranges, dataset.range)) {
      temperatureRange = dataset.range;
      render();
      (_e = Array.from(main.querySelectorAll("[data-range]")).find((option2) => option2.dataset.range === temperatureRange)) == null ? void 0 : _e.focus();
    }
    if (id === "stats-back") {
      if ((_f = history.state) == null ? void 0 : _f.detail) history.back();
      else navigate(1);
    }
    if (id === "stats-new-season" && demo) {
      navigate(1);
      resetOptions = true;
      render();
    }
    if (id === "stats-reset-today" || dataset.statsReset) {
      pendingStatsReset = (_g = dataset.statsReset) != null ? _g : "today";
      render();
      (_h = main.querySelector("#stats-reset-cancel")) == null ? void 0 : _h.focus();
    }
    if (id === "stats-reset-cancel") {
      pendingStatsReset = null;
      render();
    }
    if (id === "stats-reset-confirm" && pendingStatsReset) run(async () => {
      const action = pendingStatsReset;
      pendingStatsReset = null;
      if (action === "history") {
        clearLocalHistory();
        return "Wyczyszczono lokaln\u0105 histori\u0119.";
      }
      if (!saveLocal(action + "-reset:" + deviceKey(), Date.now())) throw Error("Nie zapisano resetu.");
      return action === "today" ? "Wyzerowano dzisiejsze podsumowanie w tej przegl\u0105darce." : "Wyzerowano miesi\u0119czne podsumowanie w tej przegl\u0105darce.";
    });
    if (id === "inbox") {
      inbox = !inbox;
      render();
      (_i = main.querySelector("#inbox")) == null ? void 0 : _i.focus();
    }
    if (id === "archive-toggle") {
      archiveMode = !archiveMode;
      resetOptions = false;
      render();
      (_j = main.querySelector("#archive-toggle")) == null ? void 0 : _j.focus();
    }
    if (id === "reset") {
      resetOptions = true;
      render();
      (_k = main.querySelector("#reset-save")) == null ? void 0 : _k.focus();
    }
    if (id === "reset-cancel") {
      resetOptions = false;
      render();
      (_l = main.querySelector("#reset")) == null ? void 0 : _l.focus();
    }
    if (id === "archive-only") run(async () => {
      storeArchive();
      archiveMode = true;
      selectedArchive = "";
      return "Zapisano odczyty w archiwum.";
    });
    if (id === "enable-notifications" && "Notification" in window) {
      run(async () => await Notification.requestPermission() === "granted" ? "W\u0142\u0105czono powiadomienia systemowe." : "Powiadomienia pozostaj\u0105 dost\u0119pne w aplikacji.");
    }
    if (id === "send-test-notification") {
      const status = main.querySelector("#test-notification-status");
      showSystemNotification({ id: "layzspa-pages-test-notification", type: "filter", body: "Lay-Z-Spa demo \xB7 pr\xF3bne przypomnienie o filtrze." }).then(() => {
        status.textContent = "Chrome przyj\u0105\u0142 pr\xF3b\u0119. Sprawd\u017A powiadomienia telefonu.";
      }).catch((error) => {
        status.textContent = error.message;
      });
    }
    if (id === "subscribe-test-push" && testPushKey) run(subscribeTestPush);
    if (dataset.service) navigate(0, dataset.service);
    if (activeService && (id === "service-interval" || id === "service-reset")) {
      clearServiceFeedback();
      serviceDialog = id === "service-reset" ? "reset" : "interval";
      render();
      main.querySelector(serviceDialog === "interval" ? "[data-wheel=service]" : "#service-dialog-cancel").focus();
    }
    if (id === "service-dialog-cancel" && serviceDialog) {
      const control = serviceDialog === "interval" ? "#service-interval" : "#service-reset";
      serviceDialog = null;
      render();
      (_m = main.querySelector(control)) == null ? void 0 : _m.focus();
    }
    if (id === "service-dialog-confirm" && activeService && serviceDialog) {
      const key = "services:" + deviceKey(), saved = readLocal(key, {});
      const reset = serviceDialog === "reset";
      const interval = reset ? (_o = (_n = saved[activeService]) == null ? void 0 : _n.days) != null ? _o : services[activeService][1] : paintWheel(main.querySelector("[data-wheel=service]")) + 1;
      const success = saveLocal(key, { ...saved, [activeService]: { at: reset ? Date.now() : (_q = (_p = saved[activeService]) == null ? void 0 : _p.at) != null ? _q : null, days: interval } });
      serviceDialog = null;
      render();
      showServiceFeedback(success ? reset ? "Zapisano obs\u0142ug\u0119." : "Zapisano interwa\u0142." : "Nie zapisano zmiany.", success);
      (_r = main.querySelector(reset ? "#service-reset" : "#service-interval")) == null ? void 0 : _r.focus();
    }
    if (id === "close-service") {
      if ((_s = history.state) == null ? void 0 : _s.detail) history.back();
      else navigate(0);
    }
    if (id === "refresh") run(async () => {
      await load();
      scanSchedule();
      return "Od\u015Bwie\u017Cono.";
    });
    if (id === "retry-schedule") run(loadSchedules);
    if (id === "schedule-back") navigate(0);
    if (!demo) return;
    if (id === "schedule-add" || dataset.edit !== void 0) {
      openScheduleEditor(id === "schedule-add" ? -1 : Number(dataset.edit));
    }
    if (id === "schedule-cancel") cancelScheduleEditor();
    if (id === "schedule-keep-editing") {
      scheduleEditor.confirmDiscard = false;
      render();
      main.querySelector("#schedule-dialog-title").focus();
    }
    if (id === "schedule-discard") closeScheduleEditor();
    if (dataset.pickTime) chooseScheduleTime(dataset.pickTime);
    if (id === "time-save" || id === "time-cancel") finishScheduleTime(id === "time-save");
    if (dataset.temperatureStep) {
      const form = main.querySelector("#window");
      form.elements.temp.value = Math.max(20, Math.min(40, Number(form.elements.temp.value) + Number(dataset.temperatureStep)));
      updateScheduleFields(form);
      markScheduleDirty(form);
    }
    if (dataset.remove !== void 0) {
      pendingScheduleDelete = Number(dataset.remove);
      render();
      main.querySelector("#schedule-delete-cancel").focus();
    }
    if (id === "schedule-delete-cancel") dismissScheduleDelete();
    if (id === "schedule-delete-confirm") {
      const index = pendingScheduleDelete;
      pendingScheduleDelete = null;
      run(() => saveScheduleRules(schedule.rules.filter((_, i) => i !== index)));
    }
    if (dataset.action) run(async () => {
      const role = dataset.action;
      await mock.action(mapping[role], { action: state(role).on ? "TURN_OFF" : "TURN_ON" });
      await load();
    });
    if ((id === "reset-save" || id === "reset-skip") && resetOptions)
      run(async () => {
        if (id === "reset-save") storeArchive();
        await mock.action(mapping.reset, { action: "TURN_ON" });
        demoHistory = [];
        resetOptions = false;
        await load();
        return id === "reset-save" ? "Zapisano archiwum i rozpocz\u0119to nowy sezon demo." : "Rozpocz\u0119to nowy sezon demo.";
      });
  });
  main.addEventListener("scroll", (event) => {
    var _a, _b;
    if ((_b = (_a = event.target).matches) == null ? void 0 : _b.call(_a, "[data-wheel]")) paintWheel(event.target);
  }, true);
  document.addEventListener("keydown", (event) => {
    var _a, _b, _c, _d, _e;
    if (tab === 0 && serviceDialog) {
      if (event.key === "Escape") {
        event.preventDefault();
        main.querySelector("#service-dialog-cancel").click();
        return;
      }
      const wheel2 = (_b = (_a = event.target).closest) == null ? void 0 : _b.call(_a, "[data-wheel=service]");
      if (wheel2 && ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        setWheel(wheel2, event.key === "Home" ? 0 : event.key === "End" ? 89 : Number(wheel2.dataset.selected) + (event.key === "ArrowDown" ? 1 : -1));
      }
      if (event.key === "Tab") {
        const controls3 = [...main.querySelectorAll('.service-dialog [tabindex="0"],.service-dialog button')];
        if (event.shiftKey && document.activeElement === controls3[0]) {
          event.preventDefault();
          (_c = controls3[controls3.length - 1]) == null ? void 0 : _c.focus();
        }
        if (!event.shiftKey && document.activeElement === controls3[controls3.length - 1]) {
          event.preventDefault();
          (_d = controls3[0]) == null ? void 0 : _d.focus();
        }
      }
      return;
    }
    if (tab !== 2 || !scheduleEditor && pendingScheduleDelete === null || busy) return;
    const openPicker = main.querySelector(".time-picker:not([hidden])");
    const confirmation = main.querySelector('.schedule-confirm-overlay [role="alertdialog"]');
    if (event.key === "Escape") {
      event.preventDefault();
      if (pendingScheduleDelete !== null) dismissScheduleDelete();
      else if (scheduleEditor.confirmDiscard) main.querySelector("#schedule-keep-editing").click();
      else if (openPicker) finishScheduleTime(false);
      else cancelScheduleEditor();
      return;
    }
    const wheel = event.target.closest("[data-wheel]");
    if (wheel && ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const count = wheel.querySelectorAll("[data-wheel-value]:not([hidden])").length;
      const current = Number(wheel.dataset.selected);
      setWheel(wheel, event.key === "Home" ? 0 : event.key === "End" ? count - 1 : current + (event.key === "ArrowDown" ? 1 : -1));
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = (_e = confirmation != null ? confirmation : openPicker) != null ? _e : main.querySelector("#window");
    const controls2 = [...dialog.querySelectorAll('button,input,select,[tabindex="0"]')].filter((element) => !element.matches(":disabled,[type=hidden]") && element.getClientRects().length);
    const first = controls2[0], last = controls2[controls2.length - 1];
    if (event.shiftKey && (document.activeElement === first || !controls2.includes(document.activeElement))) {
      event.preventDefault();
      last == null ? void 0 : last.focus();
    }
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first == null ? void 0 : first.focus();
    }
  });
  theme = readLocal("theme", "night") === "light" ? "light" : "night";
  readRoute();
  run(async () => {
    await load(true);
    if (tab === 2) await loadSchedules();
    scanSchedule();
  }).then(() => {
    if (!busy && tab === 0 && !activeService && !main.contains(document.activeElement)) render();
  });
  setInterval(async () => {
    if (document.hidden || busy || !demo && !token) return;
    try {
      await Promise.all([load(), updateWeather()]);
      scanSchedule();
      if (!busy && (tab === 0 || tab === 1) && !activeService && !arcDrag && !main.contains(document.activeElement)) render();
    } catch {
    }
  }, 3e4);
  readTestPushKey().then((key) => {
    if (!key) return;
    testPushKey = key;
    if (tab === 3) render();
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
  });
})();
