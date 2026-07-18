import { useState, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Upload, File, X, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface Document {
  id: string;
  name: string;
  type: string;
  uploadDate: string;
  status: "pending" | "approved" | "rejected";
}

interface DocumentUploadProps {
  documents: Document[];
  onUpload?: (file: File) => void;
  onDelete?: (id: string) => void;
}

export function DocumentUpload({ documents, onUpload, onDelete }: DocumentUploadProps) {
  const [uploadedDocs, setUploadedDocs] = useState<Document[]>(documents);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Имитация загрузки
      const newDoc: Document = {
        id: String(Date.now()),
        name: file.name,
        type: file.type,
        uploadDate: new Date().toLocaleDateString("ru-RU"),
        status: "pending",
      };
      setUploadedDocs([...uploadedDocs, newDoc]);
      onUpload?.(file);
      console.log("File uploaded:", file.name);
    }
  };

  const handleDelete = (id: string) => {
    setUploadedDocs(uploadedDocs.filter((doc) => doc.id !== id));
    onDelete?.(id);
    console.log("Document deleted:", id);
  };

  const statusLabels = {
    pending: "На проверке",
    approved: "Одобрено",
    rejected: "Отклонено",
  };

  const statusVariants = {
    pending: "secondary",
    approved: "default",
    rejected: "destructive",
  } as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Документы</CardTitle>
        <CardDescription>
          Загрузите необходимые документы (медицинские справки, согласия)
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover-elevate"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Нажмите для загрузки или перетащите файл сюда
          </p>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileSelect}
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            data-testid="input-file-upload"
          />
        </div>

        {uploadedDocs.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-medium">Загруженные документы</h4>
            {uploadedDocs.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between rounded-lg border p-3"
                data-testid={`document-${doc.id}`}
              >
                <div className="flex items-center gap-3">
                  <File className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{doc.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Загружено: {doc.uploadDate}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={statusVariants[doc.status]}>
                    {statusLabels[doc.status]}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(doc.id)}
                    data-testid={`button-delete-document-${doc.id}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
