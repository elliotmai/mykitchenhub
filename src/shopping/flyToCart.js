// src/shopping/flyToCart.js
// A ticked thing hops into the cart at the bottom of the page.

import { still } from '../cookbook/motion';

const SIZE = 28;

const flyToCart = (from) => {
  if (still() || !from?.getBoundingClientRect || !document.body.animate) return;
  const start = from.getBoundingClientRect();
  // The cart appears with the first thing in it, so look for it a beat later.
  setTimeout(() => {
    const cart = document.querySelector('.shop-cart .btn');
    if (!cart) return;
    const end = cart.getBoundingClientRect();
    const dot = document.createElement('i');
    dot.className = 'shop-hop';
    dot.style.left = `${start.left + start.width / 2 - SIZE / 2}px`;
    dot.style.top = `${start.top + start.height / 2 - SIZE / 2}px`;
    document.body.append(dot);
    const x = end.left + end.width / 2 - (start.left + start.width / 2);
    const y = end.top + end.height / 2 - (start.top + start.height / 2);
    const hop = dot.animate(
      [
        { transform: 'none', offset: 0 },
        {
          transform: `translate(${x * 0.45}px, ${Math.min(0, y) - 60}px) scale(1.1)`,
          easing: 'ease-in',
          offset: 0.4,
        },
        { transform: `translate(${x}px, ${y}px) scale(0.4)`, offset: 1 },
      ],
      { duration: 520, easing: 'ease-out' }
    );
    hop.onfinish = () => {
      dot.remove();
      cart.animate(
        [{ transform: 'none' }, { transform: 'scale(1.06)' }, { transform: 'none' }],
        220
      );
    };
    hop.oncancel = () => dot.remove();
  }, 60);
};

export default flyToCart;
