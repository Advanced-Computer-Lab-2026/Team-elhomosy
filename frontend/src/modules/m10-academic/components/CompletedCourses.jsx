import { DataTable, EmptyState, Section } from '../../../components/ui';

/** MODULE 10, req 54: courses the student has passed, with the grade and term of the passing attempt. */
export default function CompletedCourses({ rows }) {
  return (
    <Section>
      <DataTable
        caption="Completed courses"
        rows={rows}
        rowKey="courseCode"
        columns={[
          { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
          { key: 'courseName', header: 'Course' },
          { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
          { key: 'grade', header: 'Grade', width: 90 },
          { key: 'termLabel', header: 'Term' },
        ]}
        empty={<EmptyState icon="book" title="No completed courses yet" />}
      />
    </Section>
  );
}
