import { Link } from 'react-router';
import { useAuth } from '../lib/auth';

type Role = 'admin' | 'operator' | 'owner';
type Item = { to: string; icon: string; label: string; hint: string; roles?: Role[] };

/**
 * The rarely-used screens, folded out of the main menu (owner, 2026-12-05: "most of the
 * work is done under the Work Register — remove the other things and simplify the whole
 * app"). Nothing is deleted: corrections, history, backups and settings are one tap away
 * on these two plain pages.
 */
const HUBS: Record<'lists' | 'more', { title: string; intro: string; items: Item[] }> = {
  lists: {
    title: 'Names & lists',
    intro: 'The names the app picks from. Add or change one here.',
    items: [
      {
        to: '/masters/contractors',
        icon: '🧵',
        label: 'Job Workers',
        hint: 'who stitches — and their usual rate',
      },
      {
        to: '/masters/staff',
        icon: '🧍',
        label: 'Checkers & Packers',
        hint: 'who checks and packs — and their rate',
      },
      { to: '/masters/colors', icon: '🎨', label: 'Colors', hint: 'cloth colours' },
      { to: '/masters/sizes', icon: '📏', label: 'Sizes', hint: 'HR, PIPE, JUMBO …' },
      {
        to: '/masters/vendors',
        icon: '🏬',
        label: 'Cloth Sellers',
        hint: 'who the cloth is bought from',
      },
    ],
  },
  more: {
    title: 'More',
    intro: 'Everything else — history, corrections and settings.',
    items: [
      {
        to: '/discrepancies',
        icon: '⚖️',
        label: 'Short / Extra Pieces',
        hint: 'differences to look at',
      },
      {
        to: '/trace',
        icon: '🧭',
        label: 'Find a Batch',
        hint: 'trace packed goods back to the cloth',
      },
      { to: '/jobs', icon: '📄', label: 'Job Records', hint: 'every job in full — corrections' },
      {
        to: '/checking',
        icon: '📄',
        label: 'Checking Records',
        hint: 'checking & packing in full — bundles, corrections',
      },
      { to: '/admin/users', icon: '👥', label: 'Users', hint: 'who can sign in', roles: ['admin'] },
      {
        to: '/admin/offices',
        icon: '🏢',
        label: 'Offices',
        hint: 'more than one office',
        roles: ['admin'],
      },
      {
        to: '/admin/opening-balances',
        icon: '🧮',
        label: 'Opening Stock',
        hint: 'stock on the first day',
        roles: ['admin'],
      },
      {
        to: '/admin/audit',
        icon: '📜',
        label: 'Who Changed What',
        hint: 'every change, by whom',
        roles: ['admin'],
      },
      {
        to: '/admin/backups',
        icon: '💾',
        label: 'Backups',
        hint: 'copies of all the data',
        roles: ['admin'],
      },
      {
        to: '/admin/system',
        icon: '🩺',
        label: 'App Health',
        hint: 'updates, checks, demo',
        roles: ['admin'],
      },
    ],
  },
};

export default function HubPage({ hub }: { hub: 'lists' | 'more' }) {
  const { user } = useAuth();
  const { title, intro, items } = HUBS[hub];
  const mine = items.filter((i) => !i.roles || (user && i.roles.includes(user.role)));
  return (
    <div className="p-3 sm:p-6">
      <h1 className="mb-1 text-xl font-bold text-gray-900">{title}</h1>
      <p className="mb-3 text-base text-gray-700">{intro}</p>
      <ul className="max-w-2xl border-l border-r border-t border-[#d4d4d4] bg-white">
        {mine.map((i) => (
          <li key={i.to} className="border-b border-[#d4d4d4]">
            <Link
              to={i.to}
              className="flex min-h-[56px] items-center gap-3 px-3 py-2 hover:bg-[#e2efda]"
            >
              <span aria-hidden className="text-2xl">
                {i.icon}
              </span>
              <span className="min-w-0">
                <span className="block text-base font-semibold text-gray-900">{i.label}</span>
                <span className="block text-sm text-gray-600">{i.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
