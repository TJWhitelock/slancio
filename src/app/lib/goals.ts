// Phase K's goals live in shared/model/goals.ts, because validate.ts (which the Worker shares) cleans cfg.goals with
// cleanGoals. The app's code and the Phase K tests import them from here.
export * from '../../shared/model/goals.ts';
