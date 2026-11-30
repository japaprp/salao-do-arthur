import BusinessIcon from '@mui/icons-material/Business';
import CalendarIcon from '@mui/icons-material/CalendarToday';
import DashboardIcon from '@mui/icons-material/Dashboard';
import FinanceIcon from '@mui/icons-material/AccountBalanceWallet';
import InventoryIcon from '@mui/icons-material/Inventory2';
import PeopleIcon from '@mui/icons-material/People';
import SettingsIcon from '@mui/icons-material/Settings';

export interface NavigationItem {
  label: string;
  icon: typeof DashboardIcon;
  path: string;
}

export const navigationItems: NavigationItem[] = [
  {
    label: 'Agenda',
    icon: CalendarIcon,
    path: '/appointments',
  },
  {
    label: 'Clientes',
    icon: PeopleIcon,
    path: '/clients',
  },
  {
    label: 'Serviços',
    icon: BusinessIcon,
    path: '/services',
  },
  {
    label: 'Lojinha',
    icon: InventoryIcon,
    path: '/products',
  },
  {
    label: 'Financeiro',
    icon: FinanceIcon,
    path: '/finance',
  },
  {
    label: 'Resumo',
    icon: DashboardIcon,
    path: '/dashboard',
  },
  {
    label: 'Perfil do Artur',
    icon: SettingsIcon,
    path: '/settings',
  },
];
