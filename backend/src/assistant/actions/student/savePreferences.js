import { ApiError } from '../../../utils/ApiError.js';
import { ACTION_TYPES } from '../../contracts.js';
import { SchedulingPreference } from '../../../models/index.js';
import { findCurrentTerm, isDeadlinePassed } from '../../../services/termDeadlines.js';
import { savePreferencesFor } from '../../../controllers/m08-templates.controller.js';
import { defineAction } from '../defineAction.js';
import { versionOf } from '../../services/preferencesHelper.js';
import { openAction, targetId } from '../../tools/system/pages.js';

/**
 * save_preferences (advising students, req 57): saves the FULL preference set the student said yes to, through the
 * Preferences page's own Save (savePreferencesFor in m08-templates.controller.js). Nothing else happens: the advisor sees
 * the preferences the same way as after a page save (req 58). payload = { body, changes }.
 */


export default defineAction({
  kind: 'save_preferences',
  roles: ['student'],
  studentTypes: ['advising'],
  describe: (payload) => ({ title: 'Save your scheduling preferences', changes: payload.changes }),
  recheck: async (_payload, user, pending) => {
    if (user.student?.studentType !== 'advising') throw new ApiError(403, 'Only advising students have scheduling preferences');
    const term = await findCurrentTerm().lean();
    if (!term) throw new ApiError(409, 'No current term is set');
    if (isDeadlinePassed(term, 'advising')) throw new ApiError(403, 'The advising deadline has passed, so preferences can no longer be changed');
    const saved = await SchedulingPreference.findOne({ student: user._id, term: term._id }).select('updatedAt').lean();
    if (versionOf(saved) !== pending.baseVersion) throw new ApiError(409, 'Your preferences changed since I suggested this. Ask me again.');
  },
  execute: async (payload, user) => {
    await savePreferencesFor(user, payload.body);
    return {
      summary: 'Saved. Your advisor can see your preferences now.',
      // the first changed preference's row on the page (pref.<kind>, or pref.note), saved now so it exists
      actions: [openAction(user, 'preferences', 'Open Scheduling preferences', targetId('pref', payload.changes?.[0]?.kind ?? ''), {}, { type: ACTION_TYPES.OPEN, label: 'Open Scheduling preferences', to: '/preferences' })],
    };
  },
});
