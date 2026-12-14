import { useState } from 'react';
import { useCurrentUser } from '../../app/auth';
import { ConfirmDialog, DataTable, ErrorMessage, FormField, Select, TextInput, useToast, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { fieldErrors } from '../companies/rules';
import { useSaveUser, useSetUserAccess, useUsers, type UserRow } from './api';
import { adminErrorMessage, ROLES, userInput, type Role } from './rules';

const t = copy.admin.users;

export function UsersTab() {
  const me = useCurrentUser();
  const users = useUsers();
  const access = useSetUserAccess();
  const toast = useToast();
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [toggling, setToggling] = useState<UserRow | null>(null);

  async function toggle() {
    if (!toggling) return;
    const active = toggling.deleted_at !== null;
    try {
      await access.mutateAsync({ id: toggling.id, active });
      toast.show(active ? t.restored_toast(toggling.name) : t.removed_toast(toggling.name));
      setToggling(null);
    } catch (e) {
      toast.show(adminErrorMessage(e), 'error');
    }
  }

  const columns: Column<UserRow>[] = [
    {
      key: 'name',
      header: t.columns.name,
      render: (r) => (
        <span>
          {r.name}
          {r.profileId === me.id && <> <span className="ui-tag ui-tag--primary">{t.you}</span></>}
        </span>
      ),
      sortValue: (r) => r.name,
    },
    { key: 'email', header: t.columns.email, render: (r) => r.email, sortValue: (r) => r.email },
    { key: 'role', header: t.columns.role, render: (r) => copy.roles[r.role], sortValue: (r) => r.role },
    {
      key: 'status',
      header: t.columns.status,
      render: (r) => (r.deleted_at ? <span className="ui-tag ui-tag--warning">{t.removed}</span> : <span className="ui-tag ui-tag--success">{t.active}</span>),
      sortValue: (r) => (r.deleted_at ? 1 : 0),
    },
    { key: 'signedIn', header: t.columns.signedIn, render: (r) => (r.profileId ? t.yes : t.notYet), hideOnNarrow: true },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (r) => (
        <div className="ui-row-actions">
          {!r.deleted_at && (
            <button type="button" className="ui-btn ui-btn--small" onClick={() => setEditing(r)} aria-label={`${t.edit}: ${r.name}`}>
              {t.edit}
            </button>
          )}
          <button type="button" className="ui-btn ui-btn--small" onClick={() => setToggling(r)} aria-label={`${r.deleted_at ? t.restore : t.remove}: ${r.name}`}>
            {r.deleted_at ? t.restore : t.remove}
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="ui-toolbar">
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditing('new')}>
          {t.add}
        </button>
        <p className="ui-muted">{t.sessionsNote}</p>
      </div>
      <DataTable
        caption={t.caption}
        columns={columns}
        rows={users.data}
        rowKey={(r) => r.id}
        loading={users.isPending}
        error={users.isError ? copy.admin.loadError : null}
        onRetry={() => void users.refetch()}
        empty={{ title: t.caption }}
        isArchived={(r) => r.deleted_at !== null}
        initialSort={{ key: 'status', dir: 'asc' }}
      />
      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={toggling !== null}
        title={toggling ? (toggling.deleted_at ? t.restoreTitle(toggling.name) : t.removeTitle(toggling.name)) : ''}
        body={toggling?.deleted_at ? t.restoreBody : t.removeBody}
        confirmLabel={toggling?.deleted_at ? t.restore : t.remove}
        tone={toggling?.deleted_at ? 'primary' : 'danger'}
        busy={access.isPending}
        onConfirm={() => void toggle()}
        onCancel={() => setToggling(null)}
      />
    </>
  );
}

function UserDialog({ user, onClose }: { user: UserRow | null; onClose: () => void }) {
  const save = useSaveUser();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'team');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setFormError(null);
    const parsed = userInput.safeParse({ name, email, role });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ id: user?.id ?? null, input: parsed.data });
      toast.show(t.saved);
      onClose();
    } catch (e) {
      setFormError(adminErrorMessage(e));
    }
  }

  return (
    <ConfirmDialog open title={user ? t.edit : t.add} confirmLabel={t.save} busy={save.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <FormField label={t.fields.name} required error={errors.name}>
        <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus />
      </FormField>
      <FormField label={t.fields.email} required hint={t.fields.emailHint} error={errors.email}>
        <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={user !== null} maxLength={200} />
      </FormField>
      <FormField label={t.fields.role} required>
        <Select value={role} onChange={(e) => setRole(e.target.value as Role)} options={ROLES.map((r) => ({ value: r, label: copy.roles[r] }))} />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}
