-- Expand rooms.theme check constraint to support all 6 heritage & festival themes.
set search_path = wall, public;

alter table rooms drop constraint if exists rooms_theme_check;
alter table rooms add constraint rooms_theme_check
  check (theme in (
    'midnight-neon',
    'minimal-paper',
    'campus-sunset',
    'emerald-fest',
    'shanta-after-dark',
    'rustic-carnival'
  ));
