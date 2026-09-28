import { PageHeader, Card, CardHeader, Note } from '../ui';

/** Temporary page body until the module owner builds the real page. Delete when done. */
export default function Placeholder({ module, title, reqs }) {
  return (
    <>
      <PageHeader title={title} req={reqs} />
      <Card>
        <CardHeader title="Not built yet" icon="info" />
        <Note>
          Module {module} · requirements {reqs}. Replace this placeholder with the real page.
        </Note>
      </Card>
    </>
  );
}
