import { Fragment } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon";
import "./triage.css";

/**
 * The top of a request on every decision page (slot changes, removals, extra hours, graduation plans, exit exams),
 * so they all open the same way:
 *
 *   Mohanad Saad →  ● Pending          (the name opens the profile: teal + underline + arrow on hover)
 *   64-18215 · CS · Semester 3 · Sent 24 Nov 2026
 *   💬 Tutorial clashes with my part-time job. Any morning tutorial works.
 *   ─────────────────────────────────────────────────────────────────────────────
 *   CSEN 301  Data Structures and Algorithms
 *
 *   name     the student
 *   status   the status badge, right after the name
 *   profile  { to, state } makes the name a link to the student's profile (omit when the viewer can't open it)
 *   meta     small parts joined with " · " (ID, major, semester, sent date ...); falsy parts are skipped
 *   note     the student's own words, with a speech-bubble icon (omit when there is none: nothing is shown)
 *   course   { code, name, extra } the course the request is about, under the line
 *   divider  false: no line under the header (the page continues with its own sections)
 */
export default function RequestHeader({ name, status, profile, meta = [], note, course, divider = true }) {
  const parts = meta.filter(Boolean);
  return (
    <div className="ot-rh">
      <header className={`ot-rh__head${divider ? "" : " is-open"}`}>
        <div className="ot-rh__top">
          <h2 className="ot-rh__name">
            {profile ? (
              <Link className="ot-rh__link" to={profile.to} state={profile.state} title="Open the student's profile">
                <span className="ot-rh__link-text">{name}</span>
                <Icon name="arrowRight" size={16} />
              </Link>
            ) : (
              name
            )}
          </h2>
          {status && <span className="ot-rh__status">{status}</span>}
        </div>
        {parts.length > 0 && (
          <p className="ot-rh__meta">
            {parts.map((p, i) => (
              <Fragment key={i}>
                {i > 0 && <span aria-hidden="true"> · </span>}
                {p}
              </Fragment>
            ))}
          </p>
        )}
        {note && (
          <p className="ot-rh__note">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a8 8 0 0 1-11.7 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
            </svg>
            <span>{note}</span>
          </p>
        )}
      </header>
      {course && (
        <p className="ot-rh__course">
          <b className="ot-mono">{course.code}</b>
          <span>{course.name}</span>
          {course.extra && <span className="ot-rh__course-extra">{course.extra}</span>}
        </p>
      )}
    </div>
  );
}
