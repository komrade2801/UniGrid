import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { FileText, Plus, X, Download, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const fileFormSchema = z.object({
  url: z.string().url("Введите корректный URL"),
  notes: z.string().optional(),
});

type FileFormValues = z.infer<typeof fileFormSchema>;

interface ClassFilesSectionProps {
  classInstanceId: string;
  attachments?: Array<{ url: string; notes?: string }>;
  isEditable?: boolean;
}

export function ClassFilesSection({
  classInstanceId,
  attachments = [],
  isEditable = true,
}: ClassFilesSectionProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const { toast } = useToast();

  const form = useForm<FileFormValues>({
    resolver: zodResolver(fileFormSchema),
    defaultValues: {
      url: "",
      notes: "",
    },
  });

  const addFileMutation = useMutation({
    mutationFn: async (data: FileFormValues) => {
      const updatedAttachments = [...attachments, data];
      return await apiRequest(`/api/class-instances/${classInstanceId}`, {
        method: "PUT",
        body: JSON.stringify({ attachments: updatedAttachments }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/class-instances/${classInstanceId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/class-instances"] });
      toast({ title: "Файл добавлен" });
      setIsDialogOpen(false);
      form.reset();
    },
    onError: () => {
      toast({ title: "Ошибка при добавлении файла", variant: "destructive" });
    },
  });

  const removeFileMutation = useMutation({
    mutationFn: async (index: number) => {
      const updatedAttachments = attachments.filter((_, i) => i !== index);
      return await apiRequest(`/api/class-instances/${classInstanceId}`, {
        method: "PUT",
        body: JSON.stringify({ attachments: updatedAttachments }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/class-instances/${classInstanceId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/class-instances"] });
      toast({ title: "Файл удалён" });
    },
    onError: () => {
      toast({ title: "Ошибка при удалении файла", variant: "destructive" });
    },
  });

  const getFileNameFromUrl = (url: string) => {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const filename = pathname.substring(pathname.lastIndexOf('/') + 1);
      return filename || "Файл";
    } catch {
      return "Файл";
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Прикреплённые файлы
            </CardTitle>
            <CardDescription>
              Материалы и документы для события
            </CardDescription>
          </div>
          {isEditable && (
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" data-testid="button-add-file">
                  <Plus className="h-4 w-4 mr-2" />
                  Добавить файл
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Добавить файл</DialogTitle>
                  <DialogDescription>
                    Укажите ссылку на файл и примечания
                  </DialogDescription>
                </DialogHeader>
                <Form {...form}>
                  <form
                    onSubmit={form.handleSubmit((data) => addFileMutation.mutate(data))}
                    className="space-y-4"
                  >
                    <FormField
                      control={form.control}
                      name="url"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>URL файла</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="https://example.com/file.pdf"
                              {...field}
                              data-testid="input-file-url"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Примечания</FormLabel>
                          <FormControl>
                            <Textarea
                              placeholder="Описание файла или инструкции..."
                              {...field}
                              data-testid="input-file-notes"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="flex justify-end gap-2 pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsDialogOpen(false)}
                        data-testid="button-cancel"
                      >
                        Отмена
                      </Button>
                      <Button
                        type="submit"
                        disabled={addFileMutation.isPending}
                        data-testid="button-save-file"
                      >
                        <Upload className="h-4 w-4 mr-2" />
                        Добавить
                      </Button>
                    </div>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {attachments.length === 0 ? (
          <div className="text-center py-8">
            <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground">
              {isEditable ? "Нет прикреплённых файлов" : "Файлы не добавлены"}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {attachments.map((file, index) => (
              <div
                key={index}
                className="flex items-start gap-3 p-3 rounded-lg border hover-elevate"
                data-testid={`file-item-${index}`}
              >
                <FileText className="h-5 w-5 text-muted-foreground mt-0.5" />
                <div className="flex-1 min-w-0">
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium hover:underline truncate block"
                    data-testid={`link-file-${index}`}
                  >
                    {getFileNameFromUrl(file.url)}
                  </a>
                  {file.notes && (
                    <p className="text-xs text-muted-foreground mt-1">{file.notes}</p>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <Badge variant="outline" className="text-xs">
                      <Download className="h-3 w-3 mr-1" />
                      Скачать
                    </Badge>
                  </div>
                </div>
                {isEditable && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeFileMutation.mutate(index)}
                    data-testid={`button-remove-file-${index}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
