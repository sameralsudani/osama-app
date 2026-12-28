import { useId, useState } from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';

export default function PasswordField({ t, label, ...inputProps }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? t.hidePassword : t.showPassword;

  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input {...inputProps} id={id} type={visible ? 'text' : 'password'} autoCapitalize="off" spellCheck={false} />
        <button type="button" aria-label={toggleLabel} title={toggleLabel} onClick={() => setVisible((value) => !value)}>
          {visible ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
