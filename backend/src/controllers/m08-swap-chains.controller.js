import mongoose from 'mongoose';
import { asyncHandler } from '../utils/asyncHandler.js';
import { findCurrentTerm, isDeadlinePassed } from '../services/termDeadlines.js';
import { findSwapChains } from '../services/swapChains.js';

/** GET /api/templates/swap-chains  ->  { items, total, page, limit, openRequests }  (Coordinator) */
export const listSwapChains = asyncHandler(async (_req, res) => {
  const term = await findCurrentTerm();
  const { chains, openRequests } = term && !isDeadlinePassed(term, 'swap') ? await findSwapChains(term._id) : { chains: [], openRequests: 0 };
  res.json({ items: chains, total: chains.length, page: 1, limit: chains.length, openRequests });
});
