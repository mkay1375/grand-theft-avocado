import { createRadioDial } from "./radioDial";
import { createRadioStream, radioRange, type RadioStatus } from "./radioStream";

// Persist the slug so reordering the dial never changes a saved station
// or loads a URL supplied by storage.
const stations = [
  ["avaa", "آوا"],
  ["payam", "پیام"],
  ["javan", "جوان"],
  ["tehran", "تهران"],
  ["saba", "صبا"],
  ["varzesh", "ورزش"],
  ["iran", "ایران"],
  ["quran", "قرآن"],
];
const key = "avocado.radio";

function readStation() {
  try {
    const saved = localStorage.getItem(key);
    return stations.findIndex(([id]) => id === saved);
  } catch {
    return -1;
  }
}

export function createRadio(unlock: () => void) {
  let selected = readStation();
  let stream: ReturnType<typeof createRadioStream> | undefined;
  let distance = -1;
  let quiet = false;
  let status: RadioStatus = "off";
  const dial = createRadioDial(
    stations.map(([, name]) => name),
    select,
    unlock,
  );
  dial.setDriving(true);
  show("off");

  function show(next: RadioStatus) {
    status = next;
    dial.show(selected, selected !== -1 && quiet ? "muted" : status);
  }

  function audible() {
    return !quiet && distance < radioRange && selected !== -1;
  }

  function tune(change = false) {
    if (!stream) return show(change && selected !== -1 ? "unavailable" : "off");
    const id = stations[selected]?.[0];
    // Keep the original saved slug for آوا.
    const channel = `radio${id === "avaa" ? "ava" : id}`;
    const url = audible()
      ? `https://lb-cdn.sepehrtv.ir/securelive3/${channel}/${channel}.m3u8`
      : null;
    stream.tune(url, change);
  }

  function select(index: number) {
    // Letting go of Q over the current station should not interrupt it.
    if (selected === index && status !== "unavailable") return;
    selected = index;
    try {
      if (index === -1) localStorage.removeItem(key);
      else localStorage.setItem(key, stations[index][0]);
    } catch {
      // Private browsing may disable storage.
    }
    tune(true);
  }

  return {
    dial,
    get playing() {
      return status === "live" && audible();
    },
    connect(context: AudioContext, output: AudioNode) {
      stream = createRadioStream(context, output, show);
      stream.listen(distance);
      tune();
    },
    // Negative distance is the cabin. Infinity means no parked car to hear.
    update(metres: number, silent: boolean) {
      if (metres === distance && quiet === silent) return;
      const wasAudible = audible();
      const wasDriving = distance < 0;
      distance = metres;
      quiet = silent;
      const driving = distance < 0;
      if (driving !== wasDriving) dial.setDriving(driving);
      const playing = audible();
      if (playing !== wasAudible) tune();
      if (playing) stream?.listen(distance);
    },
  };
}
