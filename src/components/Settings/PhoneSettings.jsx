// src/components/Settings/PhoneSettings.jsx
// Settings, On your phone: what KitchenHub does once it is on a home screen.

import React from 'react';
import { Share, Smartphone, WifiOff } from 'lucide-react';

const TIPS = [
  {
    Icon: Smartphone,
    title: 'Put it on your home screen',
    text: 'On an iPhone, open KitchenHub in Safari, tap Share, then Add to Home Screen. On Android, open it in Chrome, tap the menu, then Install app.',
  },
  {
    Icon: Share,
    title: 'Share a recipe to KitchenHub',
    text: 'On Android, tap Share on any page or reel and pick KitchenHub. It opens ready for you to check. On an iPhone, copy the link and paste it into Add recipe.',
  },
  {
    Icon: WifiOff,
    title: 'If you lose the signal',
    text: 'What you have open stays on the screen, and a note says you are offline. Wait for the signal before you change anything.',
  },
];

const PhoneSettings = () => (
  <ul className="settings-tips">
    {TIPS.map(({ Icon, title, text }) => (
      <li key={title}>
        <Icon size={24} aria-hidden="true" />
        <div>
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
      </li>
    ))}
  </ul>
);

export default PhoneSettings;
