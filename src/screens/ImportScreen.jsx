import { FiCommand } from 'react-icons/fi';
import ImportFiles from '../components/ImportFiles.jsx';
import ImportQueue from '../components/ImportQueue.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';

export default function ImportScreen({ queue, t, language, dashboard, suppliers, loadingSuppliers, importMetadata, setImportMetadata, onManageSuppliers, renderIdentifier }) {
  return (
    <>
      <PageIntro
        title={t.importTitle}
        description={t.importDescription}
        eyebrow={t.pageEyebrow}
      />
      <ImportFiles
        queue={queue}
        t={t}
        dashboard={dashboard}
        suppliers={suppliers}
        loadingSuppliers={loadingSuppliers}
        importMetadata={importMetadata}
        setImportMetadata={setImportMetadata}
        onManageSuppliers={onManageSuppliers}
      />
      <ImportQueue
        queue={queue}
        t={t}
        language={language}
        renderIdentifier={renderIdentifier}
      />
      <section className="info-panel"><FiCommand /><span><strong>{t.localDatabase}</strong> {t.localDatabaseNote}</span></section>
    </>
  );
}
