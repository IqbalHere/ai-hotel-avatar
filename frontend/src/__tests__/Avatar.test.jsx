// frontend/src/__tests__/Avatar.test.jsx
import React from "react";
import { describe, test, expect } from 'vitest';
import { render, screen } from "@testing-library/react";
import Avatar from "../components/Avatar";

test("renders avatar and badge", () => {
  render(<Avatar speaking={false} />);
  const badge = screen.getByText(/Idle|Speaking/);
  expect(!!badge).toBeTruthy();
});

test("shows speaking badge when speaking=true", () => {
  render(<Avatar speaking={true} />);
  const badge = screen.getByText(/Speaking/);
  expect(!!badge).toBeTruthy();
});
