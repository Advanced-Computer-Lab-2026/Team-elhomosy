import { useEffect, useRef } from 'react';
import { Button } from '../components/ui';
import Markdown from './Markdown';
import Cards from './cards';
import { isAppPath, runAction } from './actions';
import { usePlay } from './driver/DriverProvider';
import ShowMe from './driver/ShowMe';

/** The conversation: user messages on the right, the assistant's on the left with its cards and buttons. */
export default function MessageList({ messages, sending }) {
  const play = usePlay();
  const end = useRef(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, sending]);

  return (
    <div className="hs-messages">
      {messages.map((m) =>
        m.role === 'user' ? (
          <div key={m.id} className="hs-msg hs-msg--user">
            <div className="hs-bubble hs-bubble--user">{m.content}</div>
          </div>
        ) : (
          <div key={m.id} className="hs-msg hs-msg--bot">
            <div className="hs-bubble hs-bubble--bot">
              <Markdown text={m.content} />
            </div>
            {m.cards?.length > 0 && <Cards cards={m.cards} />}
            {m.steps?.length > 0 && <ShowMe id={m.id} steps={m.steps} />}
            {m.actions?.filter((a) => isAppPath(a.to)).length > 0 && (
              <div className="hs-actions">
                {m.actions
                  .filter((a) => isAppPath(a.to))
                  .map((a, i) => (
                    <Button key={i} size="sm" variant={i === 0 ? 'primary' : 'secondary'} icon={a.type === 'prefill' ? 'pencil' : 'arrowRight'} onClick={() => runAction(a, play)}>
                      {a.label}
                    </Button>
                  ))}
              </div>
            )}
          </div>
        )
      )}
      {sending && (
        <div className="hs-msg hs-msg--bot" aria-hidden="true">
          <div className="hs-bubble hs-bubble--bot hs-typing">
            <span />
            <span />
            <span />
          </div>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}
