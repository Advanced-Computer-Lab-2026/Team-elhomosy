import { useMemo, useState } from 'react';
import { Card, CardHeader, DataTable, NameCell, PageHeader, SearchBar, StatusBadge } from '../../../components/ui';

const MOCK_ADVISORS = [
  { _id: 'a1', fullName: 'Ahmed Mansour', email: 'ahmed.mansour@guc.edu.eg', status: 'Active in system', inAdvisingSystem: true, assignedStudents: 12, faculty: 'MET', specialty: 'Computer Science' },
  { _id: 'a2', fullName: 'Mariam Hussein', email: 'mariam.hussein@guc.edu.eg', status: 'Active in system', inAdvisingSystem: true, assignedStudents: 9, faculty: 'MET', specialty: 'AI & Data Science' },
  { _id: 'a3', fullName: 'Khaled Samir', email: 'khaled.samir@guc.edu.eg', status: 'Removed', inAdvisingSystem: false, assignedStudents: 0, faculty: 'MET', specialty: 'Software Engineering' },
  { _id: 'a4', fullName: 'Nadia Mostafa', email: 'nadia.mostafa@guc.edu.eg', status: 'Active in system', inAdvisingSystem: true, assignedStudents: 15, faculty: 'MET', specialty: 'Algorithms' },
];

export default function AdvisorsPage() {
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return MOCK_ADVISORS;

    return MOCK_ADVISORS.filter((advisor) => 
      [advisor.fullName, advisor.email, advisor.specialty].some((value) =>
        String(value).toLowerCase().includes(query)
      )
    );
  }, [search]);

  return (
    <>
      <PageHeader title="Advisors" subtitle="Advisor management and advising status" req="11, 12, 14" />

      <Card style={{ marginTop: 20 }}>
        <CardHeader title="Search advisors" icon="search" />
        <SearchBar value={search} onSearch={setSearch} placeholder="Search advisors by name, email, or specialty" />
      </Card>

      <Card style={{ marginTop: 20 }}>
        <DataTable
          rows={rows}
          rowKey="_id"
          columns={[
            {
              key: 'fullName',
              header: 'Advisor',
              width: '34%',
              render: (row) => <NameCell name={row.fullName} sub={row.email} />,
            },
            { key: 'specialty', header: 'Specialty' },
            { key: 'faculty', header: 'Faculty' },
            { key: 'assignedStudents', header: 'Students' },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <StatusBadge status={row.inAdvisingSystem ? 'Active in system' : 'Removed'} />,
            },
          ]}
          empty={
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
              No advisors match that search.
            </div>
          }
        />
      </Card>
    </>
  );
}
