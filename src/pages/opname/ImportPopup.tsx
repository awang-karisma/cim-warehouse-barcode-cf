import type { ParentComponent } from 'solid-js';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';

interface ImportPopupProps {
  open: boolean;
  title: string;
  disabled: boolean;
  onClose: () => void;
}

export const ImportPopup: ParentComponent<ImportPopupProps> = (props) => (
  <Dialog open={props.open} onOpenChange={(open) => {
    if (!open && !props.disabled) props.onClose();
  }}>
    <DialogContent class="max-w-3xl grid-cols-[minmax(0,1fr)]">
      <DialogHeader>
        <DialogTitle>{props.title}</DialogTitle>
      </DialogHeader>
      {props.children}
    </DialogContent>
  </Dialog>
);
