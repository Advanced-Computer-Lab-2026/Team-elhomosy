import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardHeader, DataTable, NameCell, PageHeader, SearchBar, StatusBadge } from '../../../components/ui';

const MOCK_STUDENTS = [
  { _id: 's1', fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', studentId: '64-10101', studentType: 'advising', major: 'CS', faculty: 'MET', status: 'Active', gpa: 1.4 },
  { _id: 's2', fullName: 'Youssef Ibrahim', email: 'youssef.ibrahim@student.guc.edu.eg', studentId: '64-10102', studentType: 'normal', major: 'AI', faculty: 'MET', status: 'Active', gpa: 2.2 },
  { _id: 's3', fullName: 'Omar Khalil', email: 'omar.khalil@student.guc.edu.eg', studentId: '64-10103', studentType: 'normal', major: 'CS', faculty: 'MET', status: 'Pending review', gpa: 3.1 },
  { _id: 's4', fullName: 'Salma Hassan', email: 'salma.hassan@student.guc.edu.eg', studentId: '64-10104', studentType: 'advising', major: 'DMET', faculty: 'MET', status: 'Active', gpa: 1.7 },
];

export default function StudentsPage() {
  const [search, setSearch] = useState('');
  const navigate = useNavigate();

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return MOCK_STUDENTS;

    return MOCK_STUDENTS.filter((student) => {
      return [student.fullName, student.email, student.studentId, student.major].some((value) =>
        String(value).toLowerCase().includes(query)
      );
    });
  }, [search]);

  return (
    <>
      <PageHeader title="Students" subtitle="Directory overview and advising status" req="6-8" />

      <Card style={{ marginTop: 20 }}>
        <CardHeader title="Search directory" icon="search" />
        <SearchBar value={search} onSearch={setSearch} placeholder="Search students by name, email, ID, or major" />
      </Card>

      <Card style={{ marginTop: 20 }}>
        <DataTable
          rows={rows}
          rowKey="_id"
          onRowClick={(student) => navigate(`/students/${student._id}`)}
          columns={[
            {
              key: 'fullName',
              header: 'Student',
              width: '32%',
              render: (row) => <NameCell name={row.fullName} sub={row.email} />,
            },
            { key: 'studentId', header: 'ID' },
            { key: 'studentType', header: 'Type' },
            { key: 'major', header: 'Major' },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <StatusBadge status={row.status} />,
            },
            { key: 'gpa', header: 'GPA', align: 'right' },
          ]}
          empty={
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
              No students match that search.
            </div>
          }
        />
      </Card>
    </>
  );
}
