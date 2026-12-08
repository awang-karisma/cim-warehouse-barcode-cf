import { IconBarcode } from '~/components/icons';
import { ROUTES } from '~/routes';

export const LABEL_PRINT_LINKS = [
  {
    page: 'manual',
    href: ROUTES.barcode,
    labelKey: 'nav.barcodePrinter',
    icon: IconBarcode,
  },
] as const;
