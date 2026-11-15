import { DataTable, EmptyState, Section } from '../../../components/ui';

/** MODULE 10, req 54: courses in progress this term (they never appear under remaining). */
export default function CurrentCourses({ rows }) {
  return (
    <Section>
      <DataTable
        caption="Current courses"
        rows={rows}
        rowKey="courseCode"
        columns={[
          { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
          { key: 'courseName', header: 'Course' },
          { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
          { key: 'termLabel', header: 'Term' },
        ]}
        empty={<EmptyState icon="clock" title="No courses in progress" />}
      />
    </Section>
  );
}
