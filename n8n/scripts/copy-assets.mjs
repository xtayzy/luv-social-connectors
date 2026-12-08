import { copyFileSync, mkdirSync } from 'node:fs';
for (const dir of ['credentials', 'nodes/LuvSocial', 'nodes/LuvSocialTrigger']) {
  mkdirSync(new URL(`../dist/${dir}/`, import.meta.url), { recursive: true });
  for (const file of ['luv-social.svg', 'luv-social.dark.svg']) {
    copyFileSync(new URL(`../${dir}/${file}`, import.meta.url), new URL(`../dist/${dir}/${file}`, import.meta.url));
  }
}
