import { FiDownload, FiTrash2, FiUploadCloud } from 'react-icons/fi';
import { PageIntro, SectionHeading } from '../components/PageHeadings.jsx';

export default function DataManagementScreen({ t, disabled, backingUp, restoring, resetting, onBackup, onRestore, onReset, licenseStatus }) {
  return (
    <>
      <PageIntro
        title={t.navDataManagement}
        description={t.dataManagementDescription}
        eyebrow={t.pageEyebrow}
      />
      {licenseStatus && <section className="panel">
        <SectionHeading title={t.licenseTitle} subtitle={t.licenseOfflineNote} />
        <p>{t.licenseExpires}: <bdi>{licenseStatus.expiresAt}</bdi></p>
        <p>{t.licenseReinstall}</p>
      </section>}
      <section className="panel">
        <SectionHeading
          title={t.dataBackupTitle}
          subtitle={t.dataBackupDescription}
        />
        <div className="export-actions">
          <button type="button" className="button button-outline" disabled={disabled} onClick={onBackup}><FiDownload />{backingUp ? t.backingUp : t.backupDatabase}</button>
          <button type="button" className="button button-outline" disabled={disabled} onClick={onRestore}><FiUploadCloud />{restoring ? t.restoring : t.restoreDatabase}</button>
        </div>
      </section>
      <section className="panel">
        <SectionHeading
          title={t.resetDatabase}
          subtitle={t.resetDescription}
        />
        <button type="button" className="button button-danger" disabled={disabled} onClick={onReset}>
          <FiTrash2 />{resetting ? t.resetting : t.resetDatabase}
        </button>
      </section>
    </>
  );
}
