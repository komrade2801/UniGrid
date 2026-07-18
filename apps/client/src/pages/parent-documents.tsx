import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Upload, FileText, CheckCircle, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

export default function ParentDocuments() {
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const { toast } = useToast();

  // TODO: remove mock data
  const documents = [
    { id: "1", name: "Медицинская справка", uploadDate: "10.10.2025", status: "approved", validUntil: "10.04.2026" },
    { id: "2", name: "Согласие родителей", uploadDate: "01.09.2025", status: "approved", validUntil: "31.08.2026" },
    { id: "3", name: "Копия свидетельства о рождении", uploadDate: "01.09.2025", status: "approved", validUntil: "-" },
  ];

  const requiredDocuments = [
    { id: "1", name: "Медицинская справка", description: "Справка от врача о допуске к занятиям", uploaded: true },
    { id: "2", name: "Согласие родителей", description: "Согласие на обработку персональных данных", uploaded: true },
    { id: "3", name: "Копия свидетельства", description: "Копия свидетельства о рождении ребёнка", uploaded: true },
  ];

  const handleMockUpload = () => {
    console.log("Upload document");
    toast({
      title: "Документ загружен",
      description: "Документ отправлен на проверку администратору",
    });
    setIsUploadDialogOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Мои документы</h1>
          <p className="text-muted-foreground">Загрузка и просмотр документов</p>
        </div>
        <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-upload-document">
              <Upload className="h-4 w-4 mr-2" />
              Загрузить документ
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>Загрузить документ</DialogTitle>
              <DialogDescription>
                Выберите тип документа и загрузите файл
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="doc-type">Тип документа</Label>
                <Select>
                  <SelectTrigger id="doc-type" data-testid="select-doc-type">
                    <SelectValue placeholder="Выберите тип" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="medical">Медицинская справка</SelectItem>
                    <SelectItem value="consent">Согласие родителей</SelectItem>
                    <SelectItem value="birth">Свидетельство о рождении</SelectItem>
                    <SelectItem value="other">Другой документ</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Файл документа</Label>
                <div className="flex items-center justify-center w-full">
                  <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-lg cursor-pointer hover-elevate">
                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                      <Upload className="w-8 h-8 mb-2 text-muted-foreground" />
                      <p className="mb-2 text-sm text-muted-foreground">
                        <span className="font-semibold">Нажмите для загрузки</span> или перетащите файл
                      </p>
                      <p className="text-xs text-muted-foreground">PDF, JPG, PNG (MAX. 10MB)</p>
                    </div>
                    <input type="file" className="hidden" data-testid="input-file-upload" />
                  </label>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsUploadDialogOpen(false)}>
                Отмена
              </Button>
              <Button onClick={handleMockUpload} data-testid="button-submit-upload">
                Загрузить
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Необходимые документы</CardTitle>
          <CardDescription>Документы, которые необходимо предоставить</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {requiredDocuments.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between rounded-lg border p-4">
                <div className="flex items-center gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-md ${doc.uploaded ? 'bg-chart-2/10' : 'bg-muted'}`}>
                    {doc.uploaded ? (
                      <CheckCircle className="h-5 w-5 text-chart-2" />
                    ) : (
                      <FileText className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div>
                    <p className="font-medium">{doc.name}</p>
                    <p className="text-sm text-muted-foreground">{doc.description}</p>
                  </div>
                </div>
                <Badge variant={doc.uploaded ? "default" : "secondary"}>
                  {doc.uploaded ? "Загружено" : "Требуется"}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Загруженные документы</CardTitle>
          <CardDescription>Все загруженные и проверенные документы</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {documents.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between rounded-lg border p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                    <FileText className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-medium">{doc.name}</p>
                    <p className="text-sm text-muted-foreground">
                      Загружено: {doc.uploadDate}
                      {doc.validUntil !== "-" && ` • Действителен до: ${doc.validUntil}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="default">
                    <CheckCircle className="h-3 w-3 mr-1" />
                    Одобрено
                  </Badge>
                  <Button variant="outline" size="sm" data-testid={`button-view-${doc.id}`}>
                    Просмотр
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
