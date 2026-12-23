// src/components/Common/Sheet.jsx
// The one panel everything small opens in: up from the bottom on a phone, in
// from the right on anything wider. Always with a title and a close button,
// and Escape or a tap outside closes it too.

import React from 'react';
import { Offcanvas } from 'react-bootstrap';
import './Sheet.css';

const WIDE = 768;

const isWide = () => {
  try {
    return window.matchMedia?.(`(min-width: ${WIDE}px)`)?.matches ?? false;
  } catch {
    return false;
  }
};

/**
 * @param {boolean}  show
 * @param {function} onHide
 * @param {string}   title
 * @param {node}     [lead]   - a line under the title
 * @param {node}     [footer] - stays in view under the scrolling part
 */
const Sheet = ({ show, onHide, title, lead = null, footer = null, className = '', children }) => {
  const id = React.useId();
  const wide = isWide();
  return (
    <Offcanvas
      show={show}
      onHide={onHide}
      placement={wide ? 'end' : 'bottom'}
      className={`sheet ${wide ? 'sheet--side' : 'sheet--bottom'} ${className}`}
      aria-labelledby={id}
    >
      <Offcanvas.Header closeButton className="sheet__head">
        <div>
          <Offcanvas.Title as="h2" id={id} className="sheet__title">
            {title}
          </Offcanvas.Title>
          {lead ? <p className="sheet__lead">{lead}</p> : null}
        </div>
      </Offcanvas.Header>
      <Offcanvas.Body className="sheet__body">{children}</Offcanvas.Body>
      {footer ? <div className="sheet__foot">{footer}</div> : null}
    </Offcanvas>
  );
};

export default Sheet;
