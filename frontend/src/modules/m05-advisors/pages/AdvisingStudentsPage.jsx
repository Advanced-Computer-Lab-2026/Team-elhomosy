import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardHeader, DataTable, NameCell, PageHeader, SearchBar, StatusBadge } from '../../../components/ui';

const MOCK_ADVISING_STUDENTS = [
  { _id: 's1', fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', studentId: '64-10101', major: 'CS', status: 'Draft ready', semester: 6 },
  { _id: 's2', fullName: 'Salma Hassan', email: 'salma.hassan@student.guc.edu.eg', studentId: '64-10104', major: 'DMET', status: 'Ready for student review', semester: 7 },
  { _id: 's3', fullName: 'Abdallah Nasser', email: 'abdallah.nasser@student.guc.edu.eg', studentId: '64-10105', major: 'AI', status: 'Processed', semester: 5 },
  { _id: 's4', fullName: 'Maya Farouk', email: 'maya.farouk@student.guc.edu.eg', studentId: '64-10106', major: 'CS', status: 'Draft ready', semester: 4 },
];

export default function AdvisingStudentsPage() {
  const [search, setSearch] = useState('');
  const navigate = useNavigate();

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return MOCK_ADVISING_STUDENTS;

    return MOCK_ADVISING_STUDENTS.filter((student) =>
      [student.fullName, student.email, student.studentId, student.major].some((value) =>
        String(value).toLowerCase().includes(query)
      )
    );
  }, [search]);

  return (
    <>
      <PageHeader title="Advising students" subtitle="Assigned students and schedule workflow" req="50, 51, 52" />

      <Card style={{ marginTop: 20 }}>
        <CardHeader title="Search students" icon="search" />
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by name, email, ID, or major" />
      </Card>

      <Card style={{ marginTop: 20 }}>
        <DataTable
          rows={rows}
          rowKey="_id"
          onRowClick={(student) => navigate(`/advising-students/${student._id}`)}
          columns={[
            {
              key: 'fullName',
              header: 'Student',
              width: '32%',
              render: (row) => <NameCell name={row.fullName} sub={row.email} />,
            },
            { key: 'studentId', header: 'ID' },
            { key: 'major', header: 'Major' },
            { key: 'semester', header: 'Semester' },
            {
              key: 'status',
              header: 'Workflow',
              render: (row) => <StatusBadge status={row.status} />,
            },
          ]}
          empty={
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
              No assigned students match that search.
            </div>
          }
        />
      </Card>
    </>
  );
}
