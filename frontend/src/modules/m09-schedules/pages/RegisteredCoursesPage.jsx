import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import PageHeader from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/Toast';
import { DataTable } from '../../../components/ui';

export default function RegisteredCoursesPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchSchedule() {
      try {
        setLoading(true);
        const { data } = await api.get('/schedules/me');
        setSchedule(data.data);
      } catch (err) {
        const msg = errorMessage(err);
        setError(msg);
        toast(msg, { tone: 'danger' });
      } finally {
        setLoading(false);
      }
    }
    fetchSchedule();
  }, [toast]);

  if (loading) return <div className="ot-loading">Loading your registered courses...</div>;
  if (error) return <div className="ot-alert ot-alert--error">{error}</div>;

  const courses = schedule?.courses || [];
  const totalCredits = courses.reduce((sum, course) => sum + (course.credits || 0), 0) || 0;
  const totalCourses = courses.length;

  const coursesData = courses.map(course => ({
    id: course.courseId,
    code: course.courseCode,
    name: course.courseName,
    credits: course.credits || 0,
  })) || [];

  const columns = [
    { key: 'code', header: 'Course Code' },
    { key: 'name', header: 'Course Name' },
    { key: 'credits', header: 'Credit Hours' },
  ];

  return (
    <div className="ot-page">
      <PageHeader
        title="My Registered Courses"
        subtitle="List of all courses you are registered for this term"
      />

      <div className="ot-schedule-summary" style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '24px', marginBottom: '32px' }}>
        <div className="ot-card">
          <div style={{ padding: '16px', borderBottom: '1px solid var(--border-color)', fontWeight: 'bold' }}>
            Course List
          </div>
          <DataTable
            rows={coursesData}
            columns={columns}
            onRowClick={(row) => navigate(`/my-courses/${row.id}`)}
          />
        </div>

        <div className="ot-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', padding: '24px', background: 'var(--primary-bg', color: 'var(--primary-fg)', borderRadius: '8px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <div style={{ fontSize: '0.9rem', opacity: 0.8, marginBottom: '4px' }}>Total Registered Credits</div>
              <div style={{ fontSize: '2.5rem', fontWeight: 'bold' }}>{totalCredits}</div>
            </div>
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: '16px' }}>
              <div style={{ fontSize: '0.9rem', opacity: 0.8, marginBottom: '4px' }}>Number of Courses</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>{totalCourses}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
