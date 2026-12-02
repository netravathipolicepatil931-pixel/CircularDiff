-- CircularDiff Migration 002: Seed Departments & Programmes
-- Safe to re-run (idempotent).

insert into public.departments (department_name, department_code)
values
  ('Computer Science & Engineering', 'CSE'),
  ('Electronics & Communication', 'ECE'),
  ('Registrar & Examination Office', 'REG'),
  ('All Departments', 'ALL')
on conflict (department_code) do nothing;

insert into public.programmes (department_id, programme_name, programme_code)
select d.id, v.programme_name, v.programme_code
from (
  values
    ('CSE', 'B.Tech Computer Science', 'BTCSE'),
    ('CSE', 'M.Tech Artificial Intelligence', 'MTAI'),
    ('ECE', 'B.Tech Electronics', 'BTECE'),
    ('ALL', 'All Programmes', 'ALL')
) as v(dept_code, programme_name, programme_code)
join public.departments d on d.department_code = v.dept_code
on conflict (programme_code) do nothing;
