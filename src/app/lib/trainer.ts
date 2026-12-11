// Phase K's split chooser lives in shared/model/trainer.ts, because validate.ts (which the Worker shares) cleans the
// stored answers (cfg.trainer) with cleanAnswers. The app's code and the Phase K tests import it from here.
export * from '../../shared/model/trainer.ts';
