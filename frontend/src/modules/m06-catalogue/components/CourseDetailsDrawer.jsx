import { Badge, Button, Drawer, KeyValue, Tag } from '../../../components/ui';
import { typeLabel, typeTone } from '../courseUtils.js';

const grid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
  gap: 'var(--space-5)',
};

const tags = { display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' };

/** Req 19: all the fields of one course, read-only, with a shortcut to edit it. */
export default function CourseDetailsDrawer({ open, course, onClose, onEdit }) {
  return (
    <Drawer
      open={open && Boolean(course)}
      onClose={onClose}
      title={course ? `${course.code} · ${course.name}` : 'Course details'}
      req="19"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" icon="pencil" onClick={() => onEdit(course)}>
            Edit course
          </Button>
        </>
      }
    >
      {course && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          <div style={grid}>
            <KeyValue label="Course code" value={<span className="ot-mono">{course.code}</span>} />
            <KeyValue label="Course name" value={course.name} />
            <KeyValue
              label="Type"
              value={
                <Badge tone={typeTone(course.courseType)} dot={false}>
                  {typeLabel(course.courseType)}
                </Badge>
              }
            />
            <KeyValue label="Faculty" value={course.faculty || '–'} />
          </div>

          <div style={grid}>
            <KeyValue label="Credit hours" value={course.creditHours} />
            <KeyValue label="Lecture hours" value={course.lectureHours ?? 0} />
            <KeyValue label="Tutorial hours" value={course.tutorialHours ?? 0} />
            <KeyValue label="Lab hours" value={course.labHours ?? 0} />
          </div>

          <KeyValue
            label="Recommended semester"
            value={
              course.recommendedFor?.length ? (
                <span style={tags}>
                  {course.recommendedFor.map((r) => (
                    <Tag key={`${r.major}-${r.semester}`}>
                      {r.major} · semester {r.semester}
                    </Tag>
                  ))}
                </span>
              ) : (
                '–'
              )
            }
          />

          <KeyValue
            label="Offering season"
            value={
              course.offeringSeasons?.length ? (
                <span style={tags}>
                  {course.offeringSeasons.map((s) => (
                    <Tag key={s}>{s}</Tag>
                  ))}
                </span>
              ) : (
                '–'
              )
            }
          />

          <KeyValue
            label="Prerequisites"
            value={
              course.prerequisites?.length ? (
                <span style={tags}>
                  {course.prerequisites.map((code) => (
                    <Tag key={code}>{code}</Tag>
                  ))}
                </span>
              ) : (
                'None'
              )
            }
          />
        </div>
      )}
    </Drawer>
  );
}
