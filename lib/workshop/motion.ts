import type { Kit } from "./project.ts";

export const RIGID_MECHANISM = {
  duration: 12,
  phases: [
    { at: 0, ko: "덮개·궤도·측면 포드", en: "Covers, tracks & side pods" },
    { at: .16, ko: "카세트·베이 캐리지", en: "Cassette & bay carriage" },
    { at: .25, ko: "지지대·발목", en: "Supports & ankles" },
    { at: .45, ko: "포신 캐리지", en: "Cannon carriage" },
    { at: .65, ko: "충격포 신장부", en: "Shock cannon extension" },
    { at: .70, ko: "부앙·접지·고정", en: "Elevation, grounding & locks" },
  ],
};

export function hasProceduralMotion(kit: Kit) {
  return !!(kit.kinematics && kit.poses?.tank && kit.poses?.siege);
}
export function canAnimateKit(kit: Kit) { return hasProceduralMotion(kit) || kit.clips.includes("deploy"); }
export function mechanismForKit(kit: Kit) { return kit.mechanism ?? (hasProceduralMotion(kit) ? RIGID_MECHANISM : undefined); }

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** The clock owns time; the existing rig owns easing and clearance sequencing. */
export class MechanismPlayback {
  progress = 0;
  paused = false;
  private speed = 1;
  private motion?: { source: number; from: number; target: number; elapsed: number; duration: number; baseDuration: number; reduced: boolean };
  get active() { return !!this.motion; }
  setSpeed(speed: number) { this.speed = Number.isFinite(speed) ? Math.max(.25, Math.min(2, speed)) : 1; }
  start(target: number, duration: number, speed: number, reduced = false, source = this.progress) {
    this.paused = false;
    this.setSpeed(speed); target = clamp(target);
    const baseDuration = Number.isFinite(duration) && duration > 0 ? duration : RIGID_MECHANISM.duration;
    this.motion = { source: clamp(source), from: this.progress, target, elapsed: 0,
      duration: baseDuration * Math.abs(target - this.progress), baseDuration, reduced };
  }
  cancel(duration: number, speed: number, reduced = false) {
    const source = this.motion?.source;
    if (source !== undefined) this.start(source, duration, speed, reduced, source);
  }
  seek(progress: number) {
    if (!Number.isFinite(progress)) return;
    this.progress = clamp(progress);
    if (this.motion) {
      this.motion.from = this.progress; this.motion.elapsed = 0;
      this.motion.duration = this.motion.baseDuration * Math.abs(this.motion.target - this.progress);
      this.paused = true;
    }
  }
  halt(progress = this.progress) {
    this.motion = undefined; this.paused = false;
    this.progress = Number.isFinite(progress) ? clamp(progress) : 0;
  }
  tick(dt: number) {
    if (!this.motion || this.paused) return false;
    const m = this.motion;
    m.elapsed += (Number.isFinite(dt) ? Math.max(0, Math.min(dt, .1)) : 0) * this.speed;
    const t = m.reduced || m.elapsed >= m.duration - 1e-9 ? 1 : m.elapsed / m.duration;
    this.progress = m.from + (m.target - m.from) * t;
    if (t === 1) { this.motion = undefined; return true; }
    return false;
  }
}
