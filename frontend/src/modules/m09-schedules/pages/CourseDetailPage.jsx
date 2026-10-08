import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import PageHeader from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/Toast';

export default function CourseDetailPage() {
  const { courseId } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchDetails() {
      try {
        setLoading(true);
        const { data: response } = await api.get(`/schedules/me/courses/${courseId}`);
        setData(response.data);
      } catch (err) {
        const msg = errorMessage(err);
        setError(msg);
        toast(msg, { tone: 'danger' });
      } finally {
        setLoading(false);
      }
    }
    fetchDetails();
  }, [courseId, toast]);

  if (loading) return <div className="ot-loading">Loading course details...</div>;
  if (error) return <div className="ot-alert ot-alert--error">{error}</div>;
  if (!data) return <div className="ot-empty">No details found for this course.</div>;

  const { course, offering, assignedGroups } = data;

  return (
    <div className="ot-page">
      <PageHeader
        title={`${course.code} - ${course.name}`}
        subtitle="Your assigned groups and session details"
      />

      <div className="ot-grid" style={{ display: 'grid', gap: '24px', marginTop: '24px' }}>
        {assignedGroups.map((group, idx) => (
          <div key={idx} className="ot-card">
            <div style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-secondary)'
            }}>
              <span style={{ fontWeight: 'bold', textTransform: 'uppercase' }}>{group.type} Group</span>
              <span className="ot-badge" style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.8rem' }}>
                Group {group.groupNumber}
              </span>
            </div>

            <div style={{ padding: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Sessions</div>
                  <div style={{ fontSize: '0.9rem' }}>
                    {group.sessions.map((s, sIdx) => (
                      <div key={sIdx} style={{ marginBottom: '4px' }}>
                        {s.day}, {s.startTime}–{s.endTime} · {s.room}
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Instructor(s)</div>
                  <div style={{ fontSize: '0.9rem' }}>
                    {offering.instructors?.length > 0
                      ? offering.instructors.join(', ')
                      : 'TBA'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}

        {assignedGroups.length === 0 && (
          <div className="ot-empty" style={{ textAlign: 'center', padding: '40px' }}>
            No groups have been assigned for this course yet.
          </div>
        )}
      </div>
    </div>
  );
}
