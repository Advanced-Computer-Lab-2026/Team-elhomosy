import { useMemo, useState } from 'react';
import { Alert, Button, Card, ConfirmDialog, EmptyState, PageHeader, PageState, useToast } from '../../../components/ui';
import { useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { approveSwapChain, fetchSwapChains } from '../api';
import '../swap-chains.css';

/**
 * Swap chains (coordinator). A chain is a loop of 2 to 4 open swap requests: X takes Y's group, Y takes Z's, Z takes X's.
 * Left: the chains found. Right: the arrow diagram and each student's old and new group.
 * Approve opens a confirm dialog that says who moves where; one click moves everybody, or nobody (one transaction).
 */
const names = (chain) => chain.moves.map((m) => m.student.fullName);
const first = (fullName) => String(fullName ?? '').split(' ')[0];

/** One point per group on a circle, one arrow per student from their old group to their new group. */
function ChainDiagram({ chain }) {
  const n = chain.moves.length;
  const size = 300;
  const c = size / 2;
  const r = 100;
  const point = (i) => ({ x: c + r * Math.sin((2 * Math.PI * i) / n), y: c - r * Math.cos((2 * Math.PI * i) / n) });
  const NODE = 27;
  const NODE_CLEARANCE = 12;
  const LABEL_HEIGHT = 26;
  return (
    <svg className="m08-chains__diagram" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Chain: ${names(chain).join(', ')}`}>
      <defs>
        <marker id="m08-arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--primary)" />
        </marker>
      </defs>
      {chain.moves.map((m, i) => {
        const a = point(i);
        const b = point((i + 1) % n);
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const ux = (b.x - a.x) / len;
        const uy = (b.y - a.y) / len;
        const x1 = a.x + ux * (NODE + NODE_CLEARANCE);
        const y1 = a.y + uy * (NODE + NODE_CLEARANCE);
        const x2 = b.x - ux * (NODE + NODE_CLEARANCE);
        const y2 = b.y - uy * (NODE + NODE_CLEARANCE);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const labelWidth = Math.min(140, Math.max(92, m.student.fullName.length * 6.2 + 20));
        const midRadius = Math.hypot(mid.x - c, mid.y - c) || 1;
        const out =
          n === 2
            ? { x: i === 0 ? labelWidth / 2 + 8 : size - labelWidth / 2 - 8, y: c }
            : { x: mid.x + ((mid.x - c) / midRadius) * 24, y: mid.y + ((mid.y - c) / midRadius) * 24 };
        const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
        const labelAngle = n === 2 ? 0 : angle > 90 ? angle - 180 : angle < -90 ? angle + 180 : angle;
        return (
          <g key={m.requestId}>
            <line className="arrow" x1={x1} y1={y1} x2={x2} y2={y2} markerEnd="url(#m08-arrowhead)" />
            <circle className="arrow-traveler" r="3.5" aria-hidden="true">
              <animateMotion dur="2.4s" begin={`${i * 0.4}s`} path={`M ${x1} ${y1} L ${x2} ${y2}`} repeatCount="indefinite" />
              <animate attributeName="opacity" begin={`${i * 0.4}s`} dur="2.4s" keyTimes="0;0.12;0.88;1" repeatCount="indefinite" values="0;1;1;0" />
            </circle>
            <g transform={`translate(${out.x} ${out.y}) rotate(${labelAngle})`}>
              <rect className="who-pill" x={-labelWidth / 2} y={-LABEL_HEIGHT / 2} width={labelWidth} height={LABEL_HEIGHT} rx={LABEL_HEIGHT / 2} />
              <text className="who" x="0" y="0" textAnchor="middle" dominantBaseline="middle">{m.student.fullName}</text>
            </g>
          </g>
        );
      })}
      {chain.moves.map((m, i) => {
        const p = point(i);
        return (
          <g key={`n-${m.requestId}`}>
            <circle className="node" cx={p.x} cy={p.y} r={NODE} />
            <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle">{m.from.studyGroup}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function SwapChainsPage() {
  const toast = useToast();
  const q = useApi(() => fetchSwapChains(), []);
  const [pickedId, setPickedId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(''); // why the chain we tried no longer works

  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const chain = items.find((c) => c.id === pickedId) ?? items[0] ?? null;

  const approve = async () => {
    if (!chain) return;
    setBusy(true);
    try {
      const { moved } = await approveSwapChain(chain.moves.map((m) => m.requestId));
      setConfirming(false);
      setStale('');
      toast(`${moved} students moved`);
    } catch (err) {
      setConfirming(false);
      setStale(err?.response?.status === 409 ? 'This chain no longer works. A student may have withdrawn or moved another way.' : errorMessage(err));
    } finally {
      setBusy(false);
      setPickedId(null);
      q.retry(); // the list is worked out again, so a stale chain disappears
    }
  };

  return (
    <>
      <PageHeader title="Swap Chains" subtitle="Students in full groups who can trade places in a loop" />
      <PageState request={q}>
        {(data) => (
          <div className="m08-swap">
            {stale && <Alert tone="danger">{stale}</Alert>}
            {items.length === 0 ? (
              <EmptyState
                icon="swap"
                title="No chains right now"
                description={`${data.openRequests} ${data.openRequests === 1 ? 'student is' : 'students are'} waiting for full groups.`}
              />
            ) : (
              <div className="m08-chains">
                <div className="m08-chains__list" role="list">
                  {items.map((c) => (
                    <button key={c.id} type="button" role="listitem" className="m08-chains__item" aria-current={c.id === chain?.id} onClick={() => setPickedId(c.id)}>
                      <strong>{c.moves.length} students</strong>
                      <span>{names(c).join(' → ')}</span>
                    </button>
                  ))}
                </div>
                {chain && (
                  <Card className="m08-chains__panel">
                    <ChainDiagram chain={chain} />
                    <table className="m08-chains__moves">
                      <thead>
                        <tr><th>Student</th><th>Old group</th><th>New group</th></tr>
                      </thead>
                      <tbody>
                        {chain.moves.map((m) => (
                          <tr key={m.requestId}>
                            <td>{m.student.fullName}</td>
                            <td>{m.from.studyGroup}</td>
                            <td>{m.to.studyGroup}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div><Button icon="check" onClick={() => setConfirming(true)}>Approve chain</Button></div>
                  </Card>
                )}
              </div>
            )}
            <ConfirmDialog
              open={confirming}
              onClose={() => setConfirming(false)}
              onConfirm={approve}
              loading={busy}
              tone="primary"
              title={`Move ${chain?.moves.length ?? ''} students?`}
              confirmLabel="Approve chain"
            >
              {chain?.moves.map((m) => `${first(m.student.fullName)} ${m.from.studyGroup} → ${m.to.studyGroup}`).join(', ')}
            </ConfirmDialog>
          </div>
        )}
      </PageState>
    </>
  );
}
