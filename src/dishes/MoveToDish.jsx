// src/dishes/MoveToDish.jsx
// Move a recipe to another dish, or to a new one.

import React, { useState } from 'react';
import { Button, Form, InputGroup } from 'react-bootstrap';

const NEW_DISH = '__new__';

const MoveToDish = ({ recipe, dish, dishes, onMove, onMoveNew }) => {
  const [target, setTarget] = useState('');
  const [newName, setNewName] = useState('');

  const move = (event) => {
    event.preventDefault();
    if (target === NEW_DISH) onMoveNew(recipe, newName);
    else if (target) onMove(recipe, target);
  };

  return (
    <Form onSubmit={move} className="d-flex flex-column gap-2">
      <InputGroup>
        <Form.Select
          aria-label={`Move ${recipe.name} to another dish`}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">Move to…</option>
          {dishes
            .filter((d) => d.id !== dish?.id)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          <option value={NEW_DISH}>A new dish…</option>
        </Form.Select>
        <Button
          type="submit"
          variant="outline-secondary"
          disabled={!target || (target === NEW_DISH && !newName.trim())}
        >
          Move
        </Button>
      </InputGroup>
      {target === NEW_DISH && (
        <Form.Control
          placeholder="New dish name"
          aria-label="New dish name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
      )}
    </Form>
  );
};

export default MoveToDish;
