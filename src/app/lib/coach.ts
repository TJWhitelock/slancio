// Phase K's trainer suggestions live in shared/model/coach.ts, because validate.ts (which the Worker shares) cleans the
// coach's store (cfg.coach) with cleanCoach. The app's code and the Phase K tests import them from here.
export * from '../../shared/model/coach.ts';
