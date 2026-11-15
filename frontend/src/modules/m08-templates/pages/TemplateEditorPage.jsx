import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, PageHeader, Spinner } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchTemplate } from '../api';
import TemplateEditor from '../components/TemplateEditor';

/**
 * Create (req 28, /templates/new) or edit (req 29, /templates/:id/edit) a schedule template on its own page.
 * /templates/new takes ?term=&major=&semester=&group= so it starts from what the templates page was showing.
 * Saving or cancelling goes back to the templates page, on the saved template.
 */
export default function TemplateEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [template, setTemplate] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    fetchTemplate(id)
      .then(setTemplate)
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  const back = (t) => {
    const p = new URLSearchParams();
    const term = t?.term?._id ?? params.get('term');
    if (term) p.set('term', term);
    p.set('major', t?.major ?? params.get('major') ?? 'CS');
    p.set('semester', String(t?.semester ?? params.get('semester') ?? '7'));
    if (t?.groupNumber) p.set('group', String(t.groupNumber));
    navigate(`/templates?${p}`);
  };

  if (id && !template) {
    return (
      <>
        <PageHeader title="Edit template" breadcrumbs={[{ label: 'Schedule templates', to: '/templates' }, { label: 'Edit' }]} />
        {error ? <Alert tone="danger" title="Could not load this template">{error} Go back to the templates and try again.</Alert> : <Spinner />}
      </>
    );
  }

  return (
    <TemplateEditor
      open
      onClose={() => back(template)}
      onSaved={back}
      template={template}
      defaults={{
        term: params.get('term') ?? '',
        major: params.get('major') ?? 'CS',
        semester: params.get('semester') ?? '7',
        groupNumber: params.get('group') ?? '1',
      }}
    />
  );
}
