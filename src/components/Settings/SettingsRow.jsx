// src/components/Settings/SettingsRow.jsx
// One setting: a title and a line of help on the left, its control on the
// right (or underneath, `stacked`, for chips and text fields).

const SettingsRow = ({ title, hint, control, children, stacked = false }) => (
  <div className={`settings-row${stacked ? ' settings-row--stacked' : ''}`}>
    <div className="settings-row__text">
      <div className="settings-row__title">{title}</div>
      {hint && <div className="settings-row__hint">{hint}</div>}
    </div>
    {control && <div className="settings-row__control">{control}</div>}
    {children && <div className="settings-row__body">{children}</div>}
  </div>
);

export default SettingsRow;
