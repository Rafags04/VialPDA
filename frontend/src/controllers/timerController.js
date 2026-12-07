import { effectiveRemainingMs, nowIso } from '../models/appModel.js';
import { hasRunningTimers } from '../models/validation.js';
import { playCountdownAlert, syncWakeLock } from '../services/deviceService.js';

export class TimerController {
  constructor(model, view, { onError } = {}) {
    this.model = model;
    this.view = view;
    this.onError = onError;
    this._intervalId = null;
  }

  sync() {
    const state = this.model.state;
    const shouldRun = Boolean(state.current)
      && hasRunningTimers(state.current.timers)
      && document.visibilityState === 'visible';

    if (shouldRun && !this._intervalId) {
      this._intervalId = window.setInterval(() => this.tick(), 80);
    } else if (!shouldRun && this._intervalId) {
      window.clearInterval(this._intervalId);
      this._intervalId = null;
    }

    syncWakeLock({
      enabled: state.wakeLockEnabled,
      active: state.screen === 'sheet' && Boolean(state.current)
    });
  }

  tick() {
    const sim = this.model.state.current;
    if (!sim) {
      this.sync();
      return;
    }

    this.view.updateTimerDisplays(this.model);

    const countdown = sim.timers?.countdown;
    if (countdown?.running && effectiveRemainingMs(countdown) <= 0) {
      countdown.running = false;
      countdown.remainingMs = 0;
      countdown.startedAt = null;
      countdown.endedAt = nowIso();
      this.sync();
      this.model.persistCurrentExam({ immediate: true }).catch((err) => this.onError?.(err, 'save'));
      playCountdownAlert();
      this.view.showToast(this.model, 'FIN DE TIEMPO REGLAMENTARIO');
      this.view.refreshTimerControls(this.model, 'countdown');
    }
  }

  async startStopwatch(key) {
    this.model.setStopwatchRunning(key, true);
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.updateTimerDisplays(this.model);
    this.view.refreshTimerControls(this.model, key);
  }

  async pauseStopwatch(key) {
    this.model.setStopwatchRunning(key, false);
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.updateTimerDisplays(this.model);
    this.view.refreshTimerControls(this.model, key);
  }

  async resetStopwatch(key) {
    this.model.resetStopwatch(key);
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.updateTimerDisplays(this.model);
    this.view.refreshTimerControls(this.model, key);
  }

  async saveParkingLap() {
    const rec = this.model.saveParkingLap();
    if (!rec) return;
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.showToast(this.model, 'Marca de maniobra guardada');
    this.view.render(this.model);
    this.sync();
  }

  async removeParkingLap(id) {
    this.model.removeParkingLap(id);
    await this.model.persistCurrentExam({ immediate: true });
    this.view.render(this.model);
    this.sync();
  }

  async setCountdownPreset(minutes) {
    this.model.applyCountdownMinutes(minutes);
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.render(this.model);
    this.sync();
  }

  async startCountdown() {
    this.model.startCountdown();
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.updateTimerDisplays(this.model);
    this.view.refreshTimerControls(this.model, 'countdown');
  }

  async pauseCountdown() {
    this.model.pauseCountdown();
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.updateTimerDisplays(this.model);
    this.view.refreshTimerControls(this.model, 'countdown');
  }

  async resetCountdown() {
    this.model.resetCountdown();
    await this.model.persistCurrentExam({ immediate: true });
    this.sync();
    this.view.updateTimerDisplays(this.model);
    this.view.refreshTimerControls(this.model, 'countdown');
  }

  handleTimerInput(target, { immediate = false } = {}) {
    const sim = this.model.state.current;
    if (!sim) return;
    const key = target.dataset.timerInput;

    if (key === 'parkingLabel') {
      sim.timers.parking.label = target.value;
      if (immediate) {
        this.model.persistCurrentExam({ immediate: true }).catch((err) => this.onError?.(err, 'save'));
      } else {
        this.model.scheduleExamSave((err) => this.onError?.(err, 'save'));
      }
      return;
    }

    if (key === 'countdownMinutes') {
      const raw = String(target.value ?? '').trim();
      // Bug #7: no resetear a 1 min mientras el usuario borra el número para escribir otro
      if (!immediate) {
        if (!raw) return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed < 1) return;
        this.model.applyCountdownMinutes(parsed);
        this.sync();
        this.view.updateTimerDisplays(this.model);
        this.view.refreshTimerControls(this.model, 'countdown');
        this.model.scheduleExamSave((err) => this.onError?.(err, 'save'));
      } else {
        this.model.applyCountdownMinutes(raw || 1);
        const appliedMin = Math.round(sim.timers.countdown.durationMs / 60000);
        target.value = String(appliedMin);
        // Actualizar estado visual de los botones de preset sin re-render completo (conserva scroll)
        this.view.root.querySelectorAll('[data-action="set-countdown"]').forEach((btn) => {
          btn.classList.toggle('is-selected', Number(btn.dataset.minutes) === appliedMin);
        });
        this.sync();
        this.view.updateTimerDisplays(this.model);
        this.view.refreshTimerControls(this.model, 'countdown');
        this.model.persistCurrentExam({ immediate: true }).catch((err) => this.onError?.(err, 'save'));
      }
    }
  }
}
