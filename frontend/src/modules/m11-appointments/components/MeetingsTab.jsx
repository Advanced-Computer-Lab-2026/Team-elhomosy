import { useState } from 'react';
import { Badge, Button, EmptyState, Icon, PageState, SearchBar, Skeleton } from '../../../components/ui';
import { dayLabel, timeOf, topicLabel } from '../meetingFormat';
import { meetingTag } from '../meetingTags';
import MeetingDetail from './MeetingDetail';
import '../meetings.css';

const PAST_SHOWN = 3;

/**
 * Meetings tab: the advisor's meetings on the left (Today, Upcoming, Past) and the open one with its brief on the right.
 * q: the list request; search / onSearch and openId / onOpen live in the URL; onChanged: reload after a change.
 */
export default function MeetingsTab({ q, search, onSearch, openId, onOpen, onChanged }) {
  const [allPast, setAllPast] = useState(false);
  return (
    <PageState request={q} skeleton={<Skeleton width="100%" height={460} radius="var(--radius-card)" />}>
      {(data) => {
        const everyone = [...data.today, ...data.upcoming, ...data.past];
        if (everyone.length === 0 && !search) {
          return (
            <div className="ap-panel">
              <EmptyState icon="calendar" title="No meetings yet" description="Meetings your students book appear here." />
            </div>
          );
        }
        // the one in the URL, else the next one still to come, else the first
        const next = data.today.find((m) => m.status === 'booked' && new Date(m.end) > new Date()) ?? everyone[0];
        const selected = everyone.find((m) => m._id === openId)?._id ?? next?._id ?? null;
        const past = allPast || search ? data.past : data.past.slice(0, PAST_SHOWN);

        const group = (title, rows, total = rows.length) =>
          rows.length > 0 && (
            <section>
              <h3 className="ap-ml__group">
                {title} · {total}
              </h3>
              <ul>
                {rows.map((m) => {
                  const tag = meetingTag(m);
                  const when = m.date === data.todayDay ? timeOf(m.start) : `${dayLabel(m.date)} · ${timeOf(m.start)}`;
                  return (
                    <li key={m._id}>
                      <button type="button" className="ap-ml__row" aria-current={m._id === selected ? 'true' : undefined} onClick={() => onOpen(m._id)}>
                        <span className="ap-ml__text">
                          <span className="ap-ml__name">{m.student.fullName}</span>
                          <span className="ap-ml__meta">
                            {when}
                            {m.date >= data.todayDay && ` · ${topicLabel(m.topic)}`}
                          </span>
                        </span>
                        {tag && <Badge tone={tag.tone}>{tag.label}</Badge>}
                        <Icon name="chevRight" size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );

        return (
          <div className="ap-meet">
            <aside className="ap-ml" aria-label="Meetings">
              <div className="ap-ml__search">
                <SearchBar value={search} onSearch={onSearch} placeholder="Search student" label="Search meetings by student name" shortcut={false} />
              </div>
              <div className="ap-ml__scroll">
                {everyone.length === 0 && <p className="ap-ml__none">No student matches “{search}”.</p>}
                {group('Today', data.today)}
                {group('Upcoming', data.upcoming)}
                {group('Past', past, data.past.length)}
                {past.length < data.past.length && (
                  <Button variant="ghost" size="sm" onClick={() => setAllPast(true)}>
                    Show all {data.past.length} past meetings
                  </Button>
                )}
              </div>
            </aside>
            <div className="ap-meet__main">
              {selected ? <MeetingDetail key={selected} id={selected} todayDay={data.todayDay} onChanged={onChanged} /> : <EmptyState icon="calendar" title="No meeting chosen" />}
            </div>
          </div>
        );
      }}
    </PageState>
  );
}
