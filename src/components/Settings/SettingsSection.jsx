// src/components/Settings/SettingsSection.jsx
// The card each Settings section sits in: icon, title, one line on what it is
// for, then the section itself.

import { Card } from 'react-bootstrap';

const SettingsSection = ({ icon: Icon, title, description, children }) => (
  <Card className="settings-card">
    <Card.Header className="settings-card__header">
      <h2 className="settings-card__title">
        {Icon && <Icon size={18} aria-hidden="true" />} {title}
      </h2>
      {description && <p className="settings-card__description">{description}</p>}
    </Card.Header>
    <Card.Body className="settings-card__body">{children}</Card.Body>
  </Card>
);

export default SettingsSection;
