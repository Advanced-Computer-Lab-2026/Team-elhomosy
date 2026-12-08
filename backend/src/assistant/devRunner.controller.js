import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { assistantConfig } from './config.js';
import { runTool } from './registry.js';

/**
 * POST /api/assistant/dev/tools/:name   body { input }   (DEVELOPMENT ONLY: ASSISTANT_DEV_TOOLS=true, otherwise 404)
 * Runs one tool exactly as the assistant would (same role / student-type / input checks) WITHOUT calling the AI model,
 * so tools can be tested in Postman without an API key.
 * 200 the raw result · the tool's error status (403, 400, 404...) with { message } when runTool returns an error
 */
export const runDevTool = asyncHandler(async (req, res) => {
  if (!assistantConfig.devTools) throw new ApiError(404, 'Not found');
  const result = await runTool(req.params.name, req.body?.input ?? {}, req.user);
  if (result.error) return res.status(result.error.status).json({ message: result.error.message });
  res.json(result);
});
