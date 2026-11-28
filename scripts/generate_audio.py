#!/usr/bin/env python3
"""Generate FishWatch2's deterministic, entirely local WAV audio assets.

Usage from the project root:
    python3 scripts/generate_audio.py
    python3 scripts/generate_audio.py --check

Only Python's standard library is used. Ambience uses periodic oscillators,
periodic noise and wrapped event envelopes so loops do not need fade-in/out.
"""

import argparse
import math
import os
import random
import struct
import sys
import wave
from array import array

SAMPLE_RATE = 44_100
LOOP_SECONDS = 16
LOOP_FRAMES = SAMPLE_RATE * LOOP_SECONDS
TAU = math.tau
PCM_SCALE = 32_767
AMBIENCE_PEAK = 0.18
SFX_PEAK = 0.42

# name: (seconds, seed)
SFX = {
    "feed-sprinkle": (1.45, 1101),
    "pellet-drop": (0.85, 1102),
    "bubble-rise": (0.72, 1103),
    "filter-start": (1.85, 1104),
    "water-pour": (1.70, 1105),
    "ui-confirm": (0.62, 1106),
    "growth-chime": (2.25, 1107),
    "fish-gulp": (0.52, 1108),
    "decor-place": (0.68, 1109),
    "photo-shutter": (0.34, 1110),
}


def rms(samples):
    return math.sqrt(sum(value * value for value in samples) / len(samples))


def periodic_noise(size, seed, stages):
    """Cosine-interpolated random knots on a circle: exactly periodic by design."""
    rng = random.Random(seed)
    knot_count = min(size, {0: size, 1: max(8, size // 64), 2: max(8, size // 1024)}[stages])
    knots = [rng.uniform(-1.0, 1.0) for _ in range(knot_count)]
    center = sum(knots) / knot_count
    knots = [value - center for value in knots]
    result = []
    for index in range(size):
        position = index * knot_count / size
        left = int(position)
        fraction = position - left
        blend = 0.5 - 0.5 * math.cos(math.pi * fraction)
        result.append(knots[left % knot_count] * (1.0 - blend) + knots[(left + 1) % knot_count] * blend)
    return result


def normalize(samples, target_peak):
    if not samples or not all(math.isfinite(value) for value in samples):
        raise ValueError("Synthesis produced empty or non-finite audio")
    peak = max(abs(value) for value in samples)
    if peak < 1e-9:
        raise ValueError("Synthesis produced silent audio")
    gain = target_peak / peak
    return [max(-1.0, min(1.0, value * gain)) for value in samples]


def add_wrapped(target, event, start):
    """Mix an event into a periodic buffer, preserving tails across the seam."""
    size = len(target)
    start %= size
    first = min(len(event), size - start)
    for index in range(first):
        target[start + index] += event[index]
    remaining = len(event) - first
    for index in range(remaining):
        target[index] += event[first + index]


def bubble(duration, seed, strength=1.0, base=480.0):
    """A small rounded, rising air bubble rather than a sharp sine beep."""
    count = round(duration * SAMPLE_RATE)
    rng = random.Random(seed)
    phase_offset = rng.uniform(0.0, TAU)
    result = []
    for index in range(count):
        t = index / SAMPLE_RATE
        progress = t / duration
        phase = TAU * (base * t + 240.0 * t * t * t / (duration * duration))
        envelope = math.sin(math.pi * min(1.0, progress)) ** 1.6
        envelope *= math.exp(-2.2 * progress)
        body = math.sin(phase + phase_offset)
        body += 0.16 * math.sin(2.0 * phase + 0.4)
        result.append(strength * envelope * body)
    return result


def soft_pluck(frequency, duration, seed, brightness=0.16):
    count = round(duration * SAMPLE_RATE)
    rng = random.Random(seed)
    phase = rng.uniform(0.0, TAU)
    result = []
    for index in range(count):
        t = index / SAMPLE_RATE
        progress = t / duration
        attack = min(1.0, t / 0.008)
        envelope = math.sin(0.5 * math.pi * attack) ** 2
        envelope *= math.exp(-5.5 * progress) * (1.0 - progress) ** 0.7
        fundamental = math.sin(TAU * frequency * t + phase)
        harmonic = math.sin(TAU * frequency * 2.0 * t + 0.3)
        result.append(envelope * (fundamental + brightness * harmonic))
    return result


def ambience(kind, seed):
    """Blend periodic water layers with sparse wrapped bubble events."""
    flow_level, mid_level, air_level, bubble_count = {
        "underwater-flow": (0.78, 0.32, 0.055, 3),
        "planted-tank": (0.70, 0.40, 0.075, 18),
        "night-tank": (0.48, 0.20, 0.030, 5),
    }[kind]
    low = periodic_noise(LOOP_FRAMES, seed, 2)
    middle = periodic_noise(LOOP_FRAMES, seed + 1, 1)
    air = periodic_noise(LOOP_FRAMES, seed + 2, 0)
    # Reduce the white-noise layer to a soft, diffuse filter hiss.
    air = [0.5 * (air[(i - 1) % LOOP_FRAMES] + air[(i + 1) % LOOP_FRAMES]) for i in range(LOOP_FRAMES)]
    samples = []
    for index in range(LOOP_FRAMES):
        t = index / SAMPLE_RATE
        angle = TAU * index / LOOP_FRAMES
        # All LFOs and hum harmonics complete whole cycles in exactly 16 s.
        drift = 0.82 + 0.12 * math.sin(angle) + 0.06 * math.sin(2 * angle + 0.7)
        hum = 0.045 * math.sin(TAU * 43.125 * t)
        hum += 0.018 * math.sin(TAU * 86.25 * t + 0.5)
        value = flow_level * low[index] * drift
        value += mid_level * middle[index] * (0.85 + 0.15 * math.sin(angle + 1.2))
        value += air_level * air[index]
        value += hum * (1.4 if kind == "night-tank" else 1.0)
        samples.append(value)

    rng = random.Random(seed + 100)
    for event_index in range(bubble_count):
        start = rng.randrange(LOOP_FRAMES)
        duration = rng.uniform(0.055, 0.13)
        level = rng.uniform(0.018, 0.045)
        if kind == "night-tank":
            level *= 0.65
        event = bubble(duration, seed + 200 + event_index, level, rng.uniform(360, 560))
        add_wrapped(samples, event, start)

    return normalize(samples, AMBIENCE_PEAK)


def sfx_feed_sprinkle(seed):
    rng = random.Random(seed)
    count = round(SFX["feed-sprinkle"][0] * SAMPLE_RATE)
    result = [0.0] * count
    for _ in range(42):
        event = soft_pluck(rng.uniform(720, 1450), rng.uniform(0.025, 0.065), rng.randrange(1 << 30), 0.04)
        start = rng.randrange(max(1, count - len(event)))
        for index, value in enumerate(event):
            result[start + index] += value * rng.uniform(0.018, 0.052)
    # Broad, quiet sand-like texture under the individual grains.
    noise = periodic_noise(count, seed + 1, 1)
    for index in range(count):
        t = index / SAMPLE_RATE
        result[index] += noise[index] * 0.012 * math.sin(math.pi * index / count) ** 2
    return result


def sfx_pellet_drop(seed):
    rng = random.Random(seed)
    result = [0.0] * round(SFX["pellet-drop"][0] * SAMPLE_RATE)
    for event_index, start_seconds in enumerate((0.03, 0.19, 0.40, 0.61)):
        event = soft_pluck(rng.uniform(150, 220), 0.20, seed + event_index, 0.08)
        start = round(start_seconds * SAMPLE_RATE)
        for index, value in enumerate(event):
            result[start + index] += value * 0.26
    return result


def sfx_bubble_rise(seed):
    rng = random.Random(seed)
    result = [0.0] * round(SFX["bubble-rise"][0] * SAMPLE_RATE)
    for event_index, start_seconds in enumerate((0.04, 0.23, 0.46)):
        event = bubble(0.17, seed + event_index, 0.22, rng.uniform(400, 550))
        start = round(start_seconds * SAMPLE_RATE)
        for index, value in enumerate(event):
            result[start + index] += value
    return result


def sfx_filter_start(seed):
    duration = SFX["filter-start"][0]
    count = round(duration * SAMPLE_RATE)
    noise = periodic_noise(count, seed, 2)
    result = []
    for index in range(count):
        t = index / SAMPLE_RATE
        progress = t / duration
        ramp = (1.0 - math.exp(-t / 0.16)) * (1.0 - progress) ** 0.8
        motor = 0.16 * math.sin(TAU * 62 * t) + 0.05 * math.sin(TAU * 124 * t + 0.3)
        result.append(ramp * (motor + 0.32 * noise[index]))
    return result


def sfx_water_pour(seed):
    duration = SFX["water-pour"][0]
    count = round(duration * SAMPLE_RATE)
    noise = periodic_noise(count, seed, 1)
    result = []
    for index in range(count):
        progress = index / count
        envelope = math.sin(math.pi * progress) ** 1.4
        movement = 0.72 + 0.18 * math.sin(TAU * 3.5 * index / SAMPLE_RATE)
        result.append(0.30 * envelope * movement * noise[index])
    rng = random.Random(seed + 1)
    for event_index in range(13):
        event = bubble(rng.uniform(0.05, 0.11), seed + 10 + event_index, 0.035, rng.uniform(380, 620))
        start = rng.randrange(max(1, count - len(event)))
        for index, value in enumerate(event):
            result[start + index] += value
    return result


def sfx_ui_confirm(seed):
    result = [0.0] * round(SFX["ui-confirm"][0] * SAMPLE_RATE)
    for frequency, start_seconds, level in ((392.0, 0.0, 0.22), (587.33, 0.105, 0.19)):
        event = soft_pluck(frequency, 0.48, seed + round(frequency), 0.08)
        start = round(start_seconds * SAMPLE_RATE)
        for index, value in enumerate(event):
            result[start + index] += value * level
    return result


def sfx_growth_chime(seed):
    result = [0.0] * round(SFX["growth-chime"][0] * SAMPLE_RATE)
    # Open pentatonic voicing, with reduced upper harmonics and a long soft tail.
    for event_index, (frequency, start_seconds) in enumerate(
        ((523.25, 0.0), (659.25, 0.17), (783.99, 0.36), (1046.50, 0.61))
    ):
        event = soft_pluck(frequency, 1.55, seed + event_index, 0.06)
        start = round(start_seconds * SAMPLE_RATE)
        for index, value in enumerate(event):
            result[start + index] += value * (0.18 - event_index * 0.018)
    return result


def sfx_fish_gulp(seed):
    duration = SFX["fish-gulp"][0]
    count = round(duration * SAMPLE_RATE)
    noise = periodic_noise(count, seed, 2)
    result = []
    for index in range(count):
        t = index / SAMPLE_RATE
        progress = t / duration
        phase = TAU * (210 * t - 120 * t * t)
        envelope = math.sin(math.pi * progress) ** 1.8
        result.append(envelope * (0.23 * math.sin(phase) + 0.15 * noise[index]))
    event = bubble(0.13, seed + 1, 0.17, 430)
    start = round(0.27 * SAMPLE_RATE)
    for index, value in enumerate(event):
        result[start + index] += value
    return result


def sfx_decor_place(seed):
    duration = SFX["decor-place"][0]
    count = round(duration * SAMPLE_RATE)
    noise = periodic_noise(count, seed, 1)
    result = []
    for index in range(count):
        t = index / SAMPLE_RATE
        progress = t / duration
        envelope = math.sin(math.pi * min(1.0, t / 0.055) / 2) ** 2 if t < 0.055 else 0.0
        envelope *= math.exp(-9.0 * progress)
        thud = 0.30 * math.sin(TAU * (92 * t - 18 * t * t))
        result.append(envelope * (thud + 0.23 * noise[index]))
    # A few tiny pebbles settle after the main soft contact.
    rng = random.Random(seed + 1)
    for event_index in range(5):
        event = soft_pluck(rng.uniform(500, 900), 0.045, seed + 10 + event_index, 0.03)
        start = round(rng.uniform(0.07, 0.39) * SAMPLE_RATE)
        for index, value in enumerate(event):
            result[start + index] += value * 0.035
    return result


def sfx_photo_shutter(seed):
    duration = SFX["photo-shutter"][0]
    count = round(duration * SAMPLE_RATE)
    noise = periodic_noise(count, seed, 0)
    noise = [0.5 * (noise[(i - 1) % count] + 2 * noise[i] + noise[(i + 1) % count]) for i in range(count)]
    result = []
    for index in range(count):
        t = index / SAMPLE_RATE
        first = math.exp(-((t - 0.035) / 0.014) ** 2)
        second = 0.7 * math.exp(-((t - 0.16) / 0.022) ** 2)
        envelope = (first + second) * (1.0 - index / count)
        result.append(envelope * (0.17 * noise[index] + 0.035 * math.sin(TAU * 260 * t)))
    return result


SFX_BUILDERS = {
    "feed-sprinkle": sfx_feed_sprinkle,
    "pellet-drop": sfx_pellet_drop,
    "bubble-rise": sfx_bubble_rise,
    "filter-start": sfx_filter_start,
    "water-pour": sfx_water_pour,
    "ui-confirm": sfx_ui_confirm,
    "growth-chime": sfx_growth_chime,
    "fish-gulp": sfx_fish_gulp,
    "decor-place": sfx_decor_place,
    "photo-shutter": sfx_photo_shutter,
}


def music_background(seed):
    """A gentle, looping ambient pad with sparse pentatonic plucks.

    The pad uses three detuned sine oscillators at low amplitude; the melody
    picks from a C-major pentatonic (C4, D4, E4, G4, A4) at a slow, irregular
    rhythm. All envelopes are smooth so the 30 s loop joins cleanly.
    """
    duration = 30
    count = round(duration * SAMPLE_RATE)
    rng = random.Random(seed)
    # Low pad: three detuned sines, very quiet, with a slow LFO.
    pad = []
    for index in range(count):
        t = index / SAMPLE_RATE
        angle = TAU * index / count
        lfo = 0.85 + 0.15 * math.sin(angle)
        value = 0.0
        for frequency in (130.81, 196.00, 261.63):
            value += 0.028 * math.sin(TAU * frequency * t)
        pad.append(value * lfo)

    # Sparse pentatonic plucks, with wrapped tails so the loop is seamless.
    notes = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33]
    melody = [0.0] * count
    event_count = 14
    for event_index in range(event_count):
        start = rng.randrange(count)
        frequency = notes[rng.randrange(len(notes))]
        pluck = soft_pluck(frequency, 2.8, seed + 3000 + event_index, 0.04)
        level = rng.uniform(0.04, 0.08)
        for offset, value in enumerate(pluck):
            melody[(start + offset) % count] += value * level

    samples = []
    for index in range(count):
        samples.append(pad[index] + melody[index])
    return normalize(samples, 0.22)


def write_wav(path, samples):
    # Tiny deterministic TPDF dither avoids quantization correlation in quiet tails.
    rng = random.Random(9081)
    frames = bytearray()
    for value in samples:
        dither = (rng.random() - rng.random()) / PCM_SCALE
        integer = round((value + dither) * PCM_SCALE)
        integer = max(-32_768, min(32_767, integer))
        frames.extend(struct.pack("<h", integer))
    with wave.open(path, "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(frames)


def generate(output_dir):
    os.makedirs(output_dir, exist_ok=True)
    for kind, seed in (("underwater-flow", 701), ("planted-tank", 702), ("night-tank", 703)):
        samples = ambience(kind, seed)
        path = os.path.join(output_dir, kind + ".wav")
        write_wav(path, samples)
        print(f"generated {os.path.basename(path)}: {LOOP_SECONDS}s, peak={max(map(abs, samples)):.3f}")
    music_samples = music_background(8001)
    music_path = os.path.join(output_dir, "background-music.wav")
    write_wav(music_path, music_samples)
    print(f"generated {os.path.basename(music_path)}: 30s, peak={max(map(abs, music_samples)):.3f}")
    for name, (_, seed) in SFX.items():
        samples = normalize(SFX_BUILDERS[name](seed), SFX_PEAK)
        path = os.path.join(output_dir, name + ".wav")
        write_wav(path, samples)
        print(f"generated {os.path.basename(path)}: {len(samples) / SAMPLE_RATE:.3f}s, peak={max(map(abs, samples)):.3f}")


def read_wav(path):
    with wave.open(path, "rb") as source:
        channels = source.getnchannels()
        width = source.getsampwidth()
        rate = source.getframerate()
        frames = source.getnframes()
        raw = source.readframes(frames)
    if width != 2 or channels != 1:
        raise ValueError(f"{path}: expected mono 16-bit PCM")
    samples = array("h")
    samples.frombytes(raw)
    if sys.byteorder != "little":
        samples.byteswap()
    return samples, frames, rate


def check(output_dir):
    expected = {name + ".wav": (SFX[name][0], SFX_PEAK) for name in SFX}
    expected.update({
        "underwater-flow.wav": (LOOP_SECONDS, AMBIENCE_PEAK),
        "planted-tank.wav": (LOOP_SECONDS, AMBIENCE_PEAK),
        "night-tank.wav": (LOOP_SECONDS, AMBIENCE_PEAK),
        "background-music.wav": (30, 0.22),
    })
    actual = {name for name in os.listdir(output_dir) if name.lower().endswith(".wav")}
    if actual != set(expected):
        raise ValueError(f"WAV inventory mismatch: missing={set(expected) - actual}, extra={actual - set(expected)}")
    print("file                    duration   rate  ch bits  peak(dBFS)  rms(dBFS)  seam")
    for name, (duration, target_peak) in expected.items():
        path = os.path.join(output_dir, name)
        samples, frames, rate = read_wav(path)
        expected_frames = round(duration * SAMPLE_RATE)
        if frames != expected_frames or abs(frames / rate - duration) > 1 / SAMPLE_RATE:
            raise ValueError(f"{name}: wrong duration/frame count {frames} @ {rate}Hz")
        if rate != SAMPLE_RATE or not samples:
            raise ValueError(f"{name}: wrong sample rate or empty audio")
        floats = [value / PCM_SCALE for value in samples]
        if not all(math.isfinite(value) for value in floats):
            raise ValueError(f"{name}: non-finite sample")
        peak = max(abs(value) for value in floats)
        if abs(peak - target_peak) > 3 / PCM_SCALE:
            raise ValueError(f"{name}: unexpected peak {peak}")
        level = rms(floats)
        if level < 0.002:
            raise ValueError(f"{name}: audio is effectively silent")
        seam = abs(floats[0] - floats[-1]) if duration == LOOP_SECONDS else 0.0
        seam_text = f"{seam:.6f}"
        if duration == LOOP_SECONDS:
            # A periodic loop should not step farther at its join than at a normal
            # adjacent-sample transition. Also catch DC offsets over the whole loop.
            deltas = [abs(floats[i] - floats[i - 1]) for i in range(1, len(floats))]
            typical = max(0.0015, sorted(deltas)[int(0.99 * len(deltas))])
            if seam > max(0.006, typical * 2.5):
                raise ValueError(f"{name}: loop seam step too large ({seam})")
            if abs(sum(floats) / len(floats)) > 0.001:
                raise ValueError(f"{name}: excessive DC offset")
        print(f"{name:23} {frames / rate:6.3f}s  {rate:5}   1   16  "
              f"{20 * math.log10(peak):9.2f}  {20 * math.log10(level):9.2f}  {seam_text}")
    print(f"PASS: {len(expected)} WAV files; all finite, normalized, correctly formatted and within peak limits.")


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="validate existing WAV files without regenerating")
    parser.add_argument("--output-dir", default=os.path.join(root, "public", "audio"))
    args = parser.parse_args()
    if args.check:
        check(args.output_dir)
    else:
        generate(args.output_dir)
        check(args.output_dir)


if __name__ == "__main__":
    main()
