import type { Component } from 'solid-js';
import type { ComponentProps } from '@solidjs/web';
import { Table } from '~/components/ui/table';

export const DataTable: Component<ComponentProps<'table'>> = (props) => {
  return (
    <div class="rounded-md border overflow-x-auto">
      <Table {...props} />
    </div>
  );
};
