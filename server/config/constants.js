/**
 * @file constants.js
 * @description Canonical role and department constants shared across backend Express routes.
 */

export const USER_ROLES = {
  CITIZEN: 'citizen',
  OFFICER: 'officer',
  DEPARTMENT_ADMIN: 'department_admin',
  SUPER_ADMIN: 'super_admin',
};

export const VALID_DEPARTMENTS = [
  'roads',
  'drainage',
  'garbage',
  'water',
  'streetlights',
  'infrastructure',
  'other',
];
