import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { Edit, Trash2, Eye } from "lucide-react";

interface Column<T> {
  key: keyof T | string;
  label: string;
  render?: (item: T) => React.ReactNode;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => void;
  onView?: (item: T) => void;
}

export function DataTable<T extends { id: string | number }>({
  data,
  columns,
  onEdit,
  onDelete,
  onView,
}: DataTableProps<T>) {
  const isMobile = useIsMobile();

  if (isMobile) {
    if (data.length === 0) {
      return (
        <div className="rounded-md border p-8 text-center text-muted-foreground">
          Нет данных
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {data.map((item) => {
          const firstColumn = columns[0];
          const otherColumns = columns.slice(1);
          
          return (
            <Card key={item.id} className="p-4">
              <div className="space-y-3">
                <div className="font-semibold text-base border-b pb-2">
                  {firstColumn.render
                    ? firstColumn.render(item)
                    : String(item[firstColumn.key as keyof T] || "")}
                </div>
                {otherColumns.map((column) => (
                  <div key={String(column.key)} className="flex flex-col gap-1">
                    <div className="text-xs text-muted-foreground font-medium">
                      {column.label}
                    </div>
                    <div className="text-sm">
                      {column.render
                        ? column.render(item)
                        : String(item[column.key as keyof T] || "")}
                    </div>
                  </div>
                ))}
                {(onEdit || onDelete || onView) && (
                  <div className="flex items-center gap-2 pt-2 border-t">
                    {onView && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onView(item)}
                        data-testid={`button-view-${item.id}`}
                        className="flex-1"
                      >
                        <Eye className="h-4 w-4 mr-2" />
                        Просмотр
                      </Button>
                    )}
                    {onEdit && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onEdit(item)}
                        data-testid={`button-edit-${item.id}`}
                        className="flex-1"
                      >
                        <Edit className="h-4 w-4 mr-2" />
                        Редактировать
                      </Button>
                    )}
                    {onDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onDelete(item)}
                        data-testid={`button-delete-${item.id}`}
                        className="flex-1 text-destructive"
                      >
                        <Trash2 className="h-4 w-4 mr-2" />
                        Удалить
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    );
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={String(column.key)}>{column.label}</TableHead>
            ))}
            {(onEdit || onDelete || onView) && (
              <TableHead className="w-[100px]">Действия</TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={columns.length + (onEdit || onDelete || onView ? 1 : 0)}
                className="h-24 text-center text-muted-foreground"
              >
                Нет данных
              </TableCell>
            </TableRow>
          ) : (
            data.map((item) => (
              <TableRow key={item.id}>
                {columns.map((column) => (
                  <TableCell key={String(column.key)}>
                    {column.render
                      ? column.render(item)
                      : String(item[column.key as keyof T] || "")}
                  </TableCell>
                ))}
                {(onEdit || onDelete || onView) && (
                  <TableCell>
                    <div className="flex items-center gap-1">
                      {onView && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onView(item)}
                          data-testid={`button-view-${item.id}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      )}
                      {onEdit && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onEdit(item)}
                          data-testid={`button-edit-${item.id}`}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                      )}
                      {onDelete && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onDelete(item)}
                          data-testid={`button-delete-${item.id}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
