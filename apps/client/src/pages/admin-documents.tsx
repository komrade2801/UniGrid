import { useState } from "react";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ParticipantLink } from "@/components/participant-link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Search, FileText, CheckCircle, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";

export default function AdminDocuments() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<any>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const { toast } = useToast();

  // TODO: remove mock data
  const pendingDocuments = [
    { id: "1", student: "Иван Иванов", documentType: "Медицинская справка", uploadDate: "10.10.2025", status: "pending", uploaderRole: "Родитель" },
    { id: "2", student: "Мария Петрова", documentType: "Согласие родителей", uploadDate: "11.10.2025", status: "pending", uploaderRole: "Родитель" },
    { id: "3", student: "Сергей Сидоров", documentType: "Медицинская справка", uploadDate: "11.10.2025", status: "pending", uploaderRole: "Родитель" },
  ];

  const approvedDocuments = [
    { id: "4", student: "Анна Васильева", documentType: "Медицинская справка", uploadDate: "08.10.2025", status: "approved", uploaderRole: "Родитель", approvedBy: "Сергей Иванов", approvedDate: "09.10.2025" },
    { id: "5", student: "Пётр Николаев", documentType: "Согласие родителей", uploadDate: "07.10.2025", status: "approved", uploaderRole: "Родитель", approvedBy: "Сергей Иванов", approvedDate: "08.10.2025" },
  ];

  const rejectedDocuments = [
    { id: "6", student: "Дмитрий Соколов", documentType: "Медицинская справка", uploadDate: "05.10.2025", status: "rejected", uploaderRole: "Родитель", rejectedReason: "Истёк срок действия" },
  ];

  const pendingColumns = [
    {
      key: "student",
      label: "Ученик",
      render: (item: typeof pendingDocuments[0]) => (
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-muted-foreground" />
          <ParticipantLink name={item.student} asText />
        </div>
      ),
    },
    { key: "documentType", label: "Тип документа" },
    { key: "uploadDate", label: "Дата загрузки" },
    { key: "uploaderRole", label: "Загрузил" },
    {
      key: "status",
      label: "Статус",
      render: (item: typeof pendingDocuments[0]) => (
        <Badge variant="secondary">На проверке</Badge>
      ),
    },
  ];

  const handleApprove = (item: any) => {
    console.log("Approve document", item);
    toast({
      title: "Документ одобрен",
      description: `Документ ${item.documentType} для ${item.student} одобрен`,
    });
  };

  const handleReject = (item: any) => {
    console.log("Reject document", item);
    toast({
      title: "Документ отклонён",
      description: `Документ ${item.documentType} для ${item.student} отклонён`,
      variant: "destructive",
    });
  };

  const handleView = (item: any) => {
    setSelectedDoc(item);
    setIsViewDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Проверка документов</h1>
        <p className="text-muted-foreground">Одобрение и отклонение загруженных документов</p>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Поиск документов..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
            data-testid="input-search-documents"
          />
        </div>
      </div>

      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending" data-testid="tab-pending-docs">На проверке ({pendingDocuments.length})</TabsTrigger>
          <TabsTrigger value="approved" data-testid="tab-approved-docs">Одобренные ({approvedDocuments.length})</TabsTrigger>
          <TabsTrigger value="rejected" data-testid="tab-rejected-docs">Отклонённые ({rejectedDocuments.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Документы на проверке</CardTitle>
              <CardDescription>Документы, ожидающие одобрения</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={pendingDocuments}
                columns={pendingColumns}
                onView={handleView}
              />
              <div className="mt-4 space-y-2">
                {pendingDocuments.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between rounded-lg border p-4">
                    <div>
                      <p className="font-medium">{doc.documentType}</p>
                      <p className="text-sm text-muted-foreground">
                        <ParticipantLink name={doc.student} asText />
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleReject(doc)}
                        data-testid={`button-reject-${doc.id}`}
                      >
                        <XCircle className="h-4 w-4 mr-1" />
                        Отклонить
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleApprove(doc)}
                        data-testid={`button-approve-${doc.id}`}
                      >
                        <CheckCircle className="h-4 w-4 mr-1" />
                        Одобрить
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="approved" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Одобренные документы</CardTitle>
              <CardDescription>Список одобренных документов</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={approvedDocuments}
                columns={[
                  ...pendingColumns,
                  { 
                    key: "approvedBy", 
                    label: "Одобрил",
                    render: (item: typeof approvedDocuments[0]) => (
                      <ParticipantLink name={item.approvedBy} asText />
                    ),
                  },
                  { key: "approvedDate", label: "Дата одобрения" },
                ]}
                onView={handleView}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rejected" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Отклонённые документы</CardTitle>
              <CardDescription>Список отклонённых документов</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={rejectedDocuments}
                columns={[
                  ...pendingColumns,
                  { key: "rejectedReason", label: "Причина отклонения" },
                ]}
                onView={handleView}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Просмотр документа</DialogTitle>
            <DialogDescription>
              {selectedDoc?.documentType} - <ParticipantLink name={selectedDoc?.student || ""} asText />
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="aspect-[3/4] rounded-lg border bg-muted flex items-center justify-center">
              <FileText className="h-24 w-24 text-muted-foreground" />
            </div>
            <div className="mt-4 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Дата загрузки:</span>
                <span>{selectedDoc?.uploadDate}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Загрузил:</span>
                <span>{selectedDoc?.uploaderRole}</span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsViewDialogOpen(false)}>
              Закрыть
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
