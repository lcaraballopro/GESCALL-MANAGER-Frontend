import { useState, useEffect } from "react";
import api from "@/services/api";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "./ui/tabs";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Progress } from "./ui/progress";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "./ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "./ui/table";
import {
    Phone,
    BarChart3,
    Upload,
    List,
    Download,
    Search,
    Filter,
    Calendar,
    FileSpreadsheet,
    Play,
    Pause,
    Loader2,
    Power,
    ArrowLeft,
    RefreshCw,
} from "lucide-react";
import { UploadWizardContent } from "./UploadWizardContent";
import { toast } from "sonner";
import { DateRangePicker } from 'react-date-range';
import { es } from 'date-fns/locale';
import 'react-date-range/dist/styles.css';
import 'react-date-range/dist/theme/default.css';
import { CampaignCallerIdSettings } from './CampaignCallerIdSettings';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

interface Campaign {
    id: string;
    name: string;
    status: "active" | "paused" | "inactive";
    totalLeads: number;
    contactedLeads: number;
    successRate: number;
    dialingMethod: string;
    activeAgents: number;
    lastActivity: string;
}

interface CampaignDetailPageProps {
    campaign: Campaign;
    onBack: () => void;
    username: string;
    userLevel: number;
}

interface DialLogRecord {
    call_date: string;
    phone_number: string;
    status: string;
    list_id: number;
    list_name: string;
    list_description: string;
    campaign_id: string;
    caller_id?: string;  // Pool CallerID from gescall_call_log
    original_callerid?: string;  // Original Vicidial callerid (V108...)
    caller_code?: string;  // Legacy field for backward compat
    outbound_cid?: string;  // Legacy field
    call_status?: string;  // DIALING, ANSWER, HANGUP, etc.
    dtmf_pressed?: string;  // DTMF from gescall_call_log
    dtmf_response?: string;  // Legacy DTMF field
    lead_status?: string;  // Lead status from vicidial_list
}

// Helper function to format date for API (YYYY-MM-DD HH:MM:SS)
const formatDateForAPI = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

export function CampaignDetailPage({
    campaign,
    onBack,
    username,
    userLevel,
}: CampaignDetailPageProps) {
    const [activeTab, setActiveTab] = useState("reports");
    const [campaignStatus, setCampaignStatus] = useState(campaign.status);
    const [isToggling, setIsToggling] = useState(false);

    // Sync status when campaign prop changes
    useEffect(() => {
        setCampaignStatus(campaign.status);
    }, [campaign.status, campaign.id]);

    // Date filter state - default to today
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [dateRange, setDateRange] = useState([
        {
            startDate: today,
            endDate: today,
            key: 'selection'
        }
    ]);
    const [showDatePicker, setShowDatePicker] = useState(false);

    // Dial log data state
    const [dialLogData, setDialLogData] = useState<DialLogRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [loadingProgress, setLoadingProgress] = useState<{ current: number; total: number } | null>(null);

    // Report filters state
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [listFilter, setListFilter] = useState("all");

    // Infinite scroll state
    const [displayedRecords, setDisplayedRecords] = useState(100);
    const recordsPerPage = 100;

    // Upload wizard state for Lists tab
    const [showUploadWizard, setShowUploadWizard] = useState(false);

    // Lists state
    const [campaignLists, setCampaignLists] = useState<any[]>([]);
    const [loadingLists, setLoadingLists] = useState(false);

    // Selected list leads state
    const [selectedList, setSelectedList] = useState<any | null>(null);
    const [listLeads, setListLeads] = useState<any[]>([]);
    const [loadingLeads, setLoadingLeads] = useState(false);
    const [leadsTotal, setLeadsTotal] = useState(0);
    const [leadsOffset, setLeadsOffset] = useState(0);
    const leadsLimit = 50;

    // Helper function to get all dates between start and end
    const getDatesBetween = (start: Date, end: Date): Date[] => {
        const dates: Date[] = [];
        const currentDate = new Date(start);
        currentDate.setHours(0, 0, 0, 0);

        const endDate = new Date(end);
        endDate.setHours(0, 0, 0, 0);

        while (currentDate <= endDate) {
            dates.push(new Date(currentDate));
            currentDate.setDate(currentDate.getDate() + 1);
        }

        return dates;
    };

    // Function to fetch dial log data (triggered by button click)
    const fetchDialLog = async () => {
        setLoading(true);
        setError(null);
        try {
            const startDate = dateRange[0].startDate;
            const endDate = dateRange[0].endDate;

            const dates = getDatesBetween(startDate, endDate);
            const totalDays = dates.length;

            if (totalDays === 1) {
                const startDatetime = `${formatDateForAPI(startDate)} 00:00:00`;
                const endDatetime = `${formatDateForAPI(endDate)} 23:59:59`;

                // Use new /call-log endpoint for correct pool CallerID
                const response = await api.getCampaignCallLog(
                    campaign.id,
                    startDatetime,
                    endDatetime
                );

                if (response.success && response.data) {
                    // Sort by date (newest first)
                    const sortedData = [...response.data].sort((a, b) =>
                        new Date(b.call_date).getTime() - new Date(a.call_date).getTime()
                    );
                    setDialLogData(sortedData);
                } else {
                    setDialLogData([]);
                }
            } else {
                setLoadingProgress({ current: 0, total: totalDays });
                const allResults: DialLogRecord[] = [];

                for (let i = 0; i < dates.length; i++) {
                    const date = dates[i];
                    const dayStart = `${formatDateForAPI(date)} 00:00:00`;
                    const dayEnd = `${formatDateForAPI(date)} 23:59:59`;

                    try {
                        // Use new /call-log endpoint for correct pool CallerID
                        const response = await api.getCampaignCallLog(
                            campaign.id,
                            dayStart,
                            dayEnd
                        );

                        if (response.success && response.data) {
                            allResults.push(...response.data);
                            setLoadingProgress({ current: i + 1, total: totalDays });
                            // Sort accumulated results
                            const sortedResults = [...allResults].sort((a, b) =>
                                new Date(b.call_date).getTime() - new Date(a.call_date).getTime()
                            );
                            setDialLogData(sortedResults);
                        }
                    } catch (err) {
                        console.error(`Error fetching day ${formatDateForAPI(date)}:`, err);
                    }
                }
                setLoadingProgress(null);
            }
        } catch (err) {
            console.error("Error fetching dial log:", err);
            setError(err instanceof Error ? err.message : "Error al cargar datos");
            toast.error("Error al cargar el reporte de llamadas");
        } finally {
            setLoading(false);
        }
    };

    // Function to fetch campaign lists
    const fetchCampaignLists = async () => {
        setLoadingLists(true);
        try {
            const response = await api.getCampaignLists(campaign.id);
            if (response.success && response.data) {
                setCampaignLists(response.data);
            } else {
                setCampaignLists([]);
            }
        } catch (err) {
            console.error("Error fetching campaign lists:", err);
            toast.error("Error al cargar las listas de la campaña");
            setCampaignLists([]);
        } finally {
            setLoadingLists(false);
        }
    };

    // Function to fetch leads for a specific list
    const fetchListLeads = async (list: any, offset = 0) => {
        setSelectedList(list);
        setLoadingLeads(true);
        setLeadsOffset(offset);
        try {
            const response = await api.getListLeads(list.list_id.toString(), leadsLimit, offset);
            if (response.success) {
                setListLeads(response.data || []);
                setLeadsTotal(response.total || 0);
            } else {
                toast.error("Error al cargar los leads de la lista");
                setListLeads([]);
            }
        } catch (err) {
            console.error("Error fetching list leads:", err);
            toast.error("Error al cargar los leads");
            setListLeads([]);
        } finally {
            setLoadingLeads(false);
        }
    };

    const closeListLeadsModal = () => {
        setSelectedList(null);
        setListLeads([]);
        setLeadsOffset(0);
        setLeadsTotal(0);
    };

    // Filter dial log records for reports
    const filteredRecords = dialLogData.filter((record) => {
        const matchesSearch =
            record.phone_number.includes(searchTerm) ||
            (record.list_name && record.list_name.toLowerCase().includes(searchTerm.toLowerCase()));
        // Use display status label for filtering (Transferido, Contestada, Rechazada, No Contesta)
        const displayStatus = getDisplayStatus(record).label;
        const matchesStatus =
            statusFilter === "all" || displayStatus === statusFilter;
        const matchesList =
            listFilter === "all" || record.list_name === listFilter;

        return matchesSearch && matchesStatus && matchesList;
    });

    // Infinite scroll calculations
    const visibleRecords = filteredRecords.slice(0, displayedRecords);
    const hasMore = displayedRecords < filteredRecords.length;

    // Reset displayed records when filters change
    useEffect(() => {
        setDisplayedRecords(100);
    }, [searchTerm, statusFilter, listFilter]);

    // Fetch lists when tab changes to lists
    useEffect(() => {
        if (activeTab === "lists") {
            fetchCampaignLists();
        }
    }, [activeTab, campaign.id]);

    // Handle scroll event for infinite loading
    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const target = e.target as HTMLDivElement;
        const { scrollTop, scrollHeight, clientHeight } = target;

        if (scrollHeight - scrollTop <= clientHeight + 100 && hasMore && !loading) {
            setDisplayedRecords(prev => prev + recordsPerPage);
        }
    };

    // Get unique display statuses and lists for filters
    // Use getDisplayStatus to show consistent labels (Transferido, Contestada, Rechazada, No Contesta)
    const uniqueStatuses = Array.from(new Set(dialLogData.map(r => getDisplayStatus(r).label))).sort();
    const uniqueLists = Array.from(new Set(dialLogData.map(r => r.list_name))).filter(Boolean).sort();

    // Vicidial status color mapping
    const getDialStatusColor = (status: string) => {
        if (["SALE", "PU", "PM", "XFER"].includes(status)) return "bg-green-500";
        if (["CB", "CALLBK", "CBHOLD"].includes(status)) return "bg-blue-500";
        if (["NA", "AA", "N", "NP", "NI"].includes(status)) return "bg-yellow-500";
        if (["B", "DROP", "XDROP", "AB", "PDROP"].includes(status)) return "bg-orange-500";
        if (["DNC", "DC", "ADC", "DNCC", "WLFLTR", "ERI"].includes(status)) return "bg-red-500";
        if (["NEW", "QUEUE"].includes(status)) return "bg-slate-400";
        if (["AM", "AL", "AFAX"].includes(status)) return "bg-purple-500";
        return "bg-slate-500";
    };

    // Translate Vicidial status codes to Spanish
    const translateLeadStatus = (status: string): { label: string; description: string } => {
        const statusMap: Record<string, { label: string; description: string }> = {
            'NEW': { label: 'Nuevo', description: 'Sin intentar' },
            'QUEUE': { label: 'En Cola', description: 'Esperando en cola' },
            'NI': { label: 'No Interesado', description: 'No mostró interés' },
            'SALE': { label: 'Venta', description: 'Venta realizada' },
            'PU': { label: 'Pickup', description: 'Llamada contestada' },
            'PM': { label: 'PM', description: 'Pickup con mensaje' },
            'XFER': { label: 'Transferido', description: 'Llamada transferida' },
            'CB': { label: 'Callback', description: 'Programado para rellamar' },
            'CALLBK': { label: 'Callback', description: 'Callback pendiente' },
            'CBHOLD': { label: 'CB Hold', description: 'Callback en espera' },
            'NA': { label: 'No Contesta', description: 'No contestó la llamada' },
            'AA': { label: 'Auto No Contesta', description: 'Timeout automático' },
            'N': { label: 'No Answer', description: 'Sin respuesta' },
            'NP': { label: 'No Party', description: 'No hay persona disponible' },
            'B': { label: 'Ocupado', description: 'Línea ocupada' },
            'AB': { label: 'Auto Ocupado', description: 'Ocupado automático' },
            'DROP': { label: 'Cortada', description: 'Llamada cortada por sistema' },
            'XDROP': { label: 'Cortada', description: 'Cortada por exceder límite' },
            'PDROP': { label: 'Perdida', description: 'Perdida por marcador predictivo' },
            'AM': { label: 'Buzón', description: 'Contestadora automática' },
            'AL': { label: 'Buzón Largo', description: 'Mensaje largo detectado' },
            'AFAX': { label: 'Fax', description: 'Línea de fax detectada' },
            'DNC': { label: 'No Llamar', description: 'Solicitó no ser llamado' },
            'DC': { label: 'Desconectado', description: 'Número desconectado' },
            'ADC': { label: 'Auto Desc.', description: 'Desconectado automático' },
            'DNCC': { label: 'Blacklist', description: 'En lista negra' },
            'WLFLTR': { label: 'Filtrado', description: 'Filtrado por lista blanca' },
            'ERI': { label: 'Error', description: 'Error en número inválido' },
            'A': { label: 'Contestado', description: 'Llamada contestada' },
            'INCALL': { label: 'En Llamada', description: 'Llamada en progreso' },
            'DEAD': { label: 'Inválido', description: 'Número inválido' },
            'DISPO': { label: 'Disposition', description: 'Pendiente de disposición' },
        };

        const upperStatus = (status || 'NEW').toUpperCase();
        return statusMap[upperStatus] || { label: status || 'Nuevo', description: 'Estado desconocido' };
    };

    // Helper to get display status based on DTMF and call status
    // Estados: Transferido (2), Rechazada, Contestada, No Contesta
    const getDisplayStatus = (record: DialLogRecord): { label: string; color: string; description: string } => {
        const dtmf = record.dtmf_pressed || record.dtmf_response;
        const callStatus = record.call_status;
        const leadStatus = (record.lead_status || record.status || '').toUpperCase();

        // 1. TRANSFERIDO - Presionó 2 para transferir (verde)
        if (dtmf === '2') {
            return { label: 'Transferido', color: 'bg-green-500', description: 'Presionó 2 - Transferido a asesor' };
        }

        // 2. CONTESTADA - Esperó todo el mensaje/timeout (azul)
        if (dtmf === 'TIMEOUT') {
            return { label: 'Contestada', color: 'bg-blue-500', description: 'Contestó y escuchó el mensaje completo' };
        }

        // 3. RECHAZADA - Contestó pero colgó sin marcar 2 (naranja)
        if (callStatus === 'HANGUP' || callStatus === 'ANSWER') {
            if (dtmf === 'NONE' || dtmf === '' || !dtmf) {
                return { label: 'Rechazada', color: 'bg-orange-500', description: 'Contestó pero colgó sin presionar 2' };
            }
            // Contestó y presionó otra tecla
            return { label: 'Rechazada', color: 'bg-orange-500', description: `Contestó y presionó ${dtmf}` };
        }

        // 3. NO CONTESTA - Llamada no conectó o Vicidial la recicló (amarillo)
        // Incluye: DIALING, NEW, NA, AA, B, etc.
        if (callStatus === 'DIALING' ||
            leadStatus === 'NEW' ||
            leadStatus === 'NA' ||
            leadStatus === 'AA' ||
            leadStatus === 'B' ||
            leadStatus === 'N' ||
            leadStatus === 'DROP' ||
            leadStatus === 'PDROP') {
            return { label: 'No Contesta', color: 'bg-yellow-500', description: 'No contestó la llamada' };
        }

        // 4. CONTESTADA - Llamada en progreso o estado desconocido (azul)
        if (callStatus === 'ANSWER') {
            return { label: 'Contestada', color: 'bg-blue-500', description: 'Llamada contestada' };
        }

        // Fallback: Si no hay call_status, usar lead_status
        if (['SALE', 'PU', 'PM', 'XFER', 'A'].includes(leadStatus)) {
            return { label: 'Contestada', color: 'bg-blue-500', description: 'Llamada contestada' };
        }

        // Default: No Contesta para cualquier otro caso
        return { label: 'No Contesta', color: 'bg-yellow-500', description: 'Estado no determinado' };
    };

    const handleDownloadReport = () => {
        const headers = ["CallerID", "Teléfono", "Fecha", "Hora", "Estado", "DTMF", "Nombre Lista", "Descripción Lista", "Campaign ID"];
        const rows = filteredRecords.map((record) => {
            const dateObj = new Date(record.call_date);
            const fecha = dateObj.toISOString().split('T')[0];
            const hora = dateObj.toTimeString().split(' ')[0];
            return [
                record.caller_id || record.caller_code || record.outbound_cid || "",
                record.phone_number,
                fecha,
                hora,
                record.lead_status || record.status || "",
                record.dtmf_pressed || record.dtmf_response || "",
                record.list_name || "",
                record.list_description || "",
                record.campaign_id,
            ];
        });

        const csvContent = [
            headers.join(","),
            ...rows.map((row) => row.map((cell) => `"${cell}"`).join(",")),
        ].join("\n");

        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `reporte_${campaign.name.replace(/\s+/g, "_")}_${formatDateForAPI(dateRange[0].startDate)}_${formatDateForAPI(dateRange[0].endDate)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);

        toast.success(`Reporte descargado: ${filteredRecords.length} registros`);
    };

    const handleClearFilters = () => {
        setSearchTerm("");
        setStatusFilter("all");
        setListFilter("all");
    };

    const handleUploadCancel = () => {
        setShowUploadWizard(false);
    };

    const handleUploadSuccess = () => {
        setShowUploadWizard(false);
        fetchCampaignLists();
        toast.success("Lista cargada exitosamente. Actualizando...");
    };

    const handleToggleCampaign = async () => {
        setIsToggling(true);
        try {
            if (campaignStatus === 'active') {
                await api.stopCampaign(campaign.id);
                setCampaignStatus('paused');
                toast.success(`Campaña ${campaign.name} detenida`);
            } else {
                await api.startCampaign(campaign.id);
                setCampaignStatus('active');
                toast.success(`Campaña ${campaign.name} iniciada`);
            }
        } catch (error: any) {
            toast.error(error.message || 'Error al cambiar estado de campaña');
        } finally {
            setIsToggling(false);
        }
    };

    const handleToggleListStatus = async (list: any) => {
        const newStatus = list.active === 'Y' ? 'N' : 'Y';
        setCampaignLists(prev => prev.map(l =>
            l.list_id === list.list_id ? { ...l, active: newStatus } : l
        ));

        try {
            await api.updateListStatus(list.list_id.toString(), newStatus);
            toast.success(`Lista ${newStatus === 'Y' ? 'activada' : 'desactivada'} correctamente`);
        } catch (error) {
            setCampaignLists(prev => prev.map(l =>
                l.list_id === list.list_id ? { ...l, active: list.active } : l
            ));
            toast.error("Error al actualizar estado de la lista");
            console.error(error);
        }
    };

    return (
        <div className="flex flex-col h-full p-6 animate-in fade-in duration-500">
            {/* Header - similar to BlacklistManager */}
            <div className="flex-shrink-0 mb-6">
                <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                    {/* Left: Back button + Title */}
                    <div className="flex items-center gap-4">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onBack}
                            className="gap-2 text-slate-600 hover:text-slate-900"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Volver
                        </Button>
                        <div className="flex items-center gap-3">
                            <h1 className="text-2xl font-bold text-slate-900">{campaign.name}</h1>
                            <Badge
                                className={`${campaignStatus === 'active'
                                    ? 'bg-green-500 hover:bg-green-600'
                                    : campaignStatus === 'paused'
                                        ? 'bg-amber-500 hover:bg-amber-600'
                                        : 'bg-slate-400 hover:bg-slate-500'
                                    } text-white`}
                            >
                                {campaignStatus === 'active' ? 'Activa' : campaignStatus === 'paused' ? 'Pausada' : 'Inactiva'}
                            </Badge>
                        </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                            <Phone className="w-4 h-4" />
                            <span>{campaign.dialingMethod}</span>
                        </div>
                        <Button
                            variant={campaignStatus === 'active' ? 'outline' : 'default'}
                            onClick={handleToggleCampaign}
                            disabled={isToggling}
                            className={`gap-2 ${campaignStatus === 'active'
                                ? 'border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700'
                                : 'bg-green-600 hover:bg-green-700 text-white'
                                }`}
                        >
                            {isToggling ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : campaignStatus === 'active' ? (
                                <><Pause className="w-4 h-4" /> Detener</>
                            ) : (
                                <><Play className="w-4 h-4" /> Iniciar</>
                            )}
                        </Button>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="flex flex-col flex-1 min-h-0"
            >
                <TabsList className="self-start mb-4">
                    <TabsTrigger value="reports" className="gap-2">
                        <BarChart3 className="w-4 h-4" />
                        Reportes
                    </TabsTrigger>
                    <TabsTrigger value="lists" className="gap-2">
                        <List className="w-4 h-4" />
                        Listas
                    </TabsTrigger>
                    {userLevel >= 9 && (
                        <TabsTrigger value="callerid" className="gap-2">
                            <Phone className="w-4 h-4" />
                            CallerID
                        </TabsTrigger>
                    )}
                </TabsList>

                {/* Tab: Reportes */}
                <TabsContent value="reports" className="flex-1 flex flex-col min-h-0 mt-0">
                    {/* Filters row */}
                    <div className="flex-shrink-0 flex flex-wrap items-end gap-3 mb-4">
                        <div className="relative">
                            <Label className="mb-1.5 block text-sm">Rango de Fechas</Label>
                            <Button
                                variant="outline"
                                onClick={() => setShowDatePicker(!showDatePicker)}
                                className="w-64 justify-start text-left font-normal"
                            >
                                <Calendar className="mr-2 h-4 w-4" />
                                {formatDateForAPI(dateRange[0].startDate)} - {formatDateForAPI(dateRange[0].endDate)}
                            </Button>
                            {showDatePicker && (
                                <div className="absolute z-50 mt-2 bg-white border rounded-lg shadow-lg">
                                    <DateRangePicker
                                        ranges={dateRange}
                                        onChange={(item: any) => setDateRange([item.selection])}
                                        locale={es}
                                        dateDisplayFormat="yyyy-MM-dd"
                                    />
                                    <div className="p-2 border-t flex justify-end">
                                        <Button size="sm" onClick={() => setShowDatePicker(false)}>Cerrar</Button>
                                    </div>
                                </div>
                            )}
                        </div>

                        <Button onClick={fetchDialLog} disabled={loading} className="gap-2">
                            <Search className="w-4 h-4" />
                            Consultar
                        </Button>

                        <Button onClick={handleDownloadReport} disabled={loading || filteredRecords.length === 0} variant="outline" className="gap-2">
                            <FileSpreadsheet className="w-4 h-4" />
                            Exportar
                        </Button>

                        <div className="flex-1" />

                        <div className="relative flex-1 max-w-xs">
                            <Label className="mb-1.5 block text-sm">Buscar</Label>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <Input
                                    placeholder="Teléfono o lista..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="pl-9"
                                />
                            </div>
                        </div>

                        <div className="w-36">
                            <Label className="mb-1.5 block text-sm">Estado</Label>
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todos</SelectItem>
                                    {uniqueStatuses.map((status) => (
                                        <SelectItem key={status} value={status}>{status}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="w-36">
                            <Label className="mb-1.5 block text-sm">Lista</Label>
                            <Select value={listFilter} onValueChange={setListFilter}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todas</SelectItem>
                                    {uniqueLists.map((listName) => (
                                        <SelectItem key={listName} value={listName}>{listName}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <Button variant="outline" onClick={handleClearFilters} className="gap-2">
                            <Filter className="w-4 h-4" />
                            Limpiar
                        </Button>

                        <Button onClick={handleDownloadReport} className="gap-2" disabled={loading || filteredRecords.length === 0}>
                            <Download className="w-4 h-4" />
                            Descargar
                        </Button>
                    </div>

                    {/* Table - full height */}
                    <div className="flex-1 overflow-auto min-h-0 bg-white rounded-lg border shadow-sm" onScroll={handleScroll}>
                        <Table>
                            <TableHeader className="sticky top-0 bg-white z-10 shadow-sm">
                                <TableRow>
                                    <TableHead className="bg-white">CallerID</TableHead>
                                    <TableHead className="bg-white">Teléfono</TableHead>
                                    <TableHead className="bg-white">Fecha</TableHead>
                                    <TableHead className="bg-white">Hora</TableHead>
                                    <TableHead className="bg-white">Estado</TableHead>
                                    <TableHead className="bg-white">DTMF</TableHead>
                                    <TableHead className="bg-white">Lista</TableHead>
                                    <TableHead className="bg-white">Descripción Lista</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading && dialLogData.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={8} className="h-24 text-center">
                                            <div className="flex items-center justify-center">
                                                <RefreshCw className="w-6 h-6 animate-spin text-slate-400 mr-2" />
                                                <span className="text-slate-500">
                                                    {loadingProgress
                                                        ? `Cargando día ${loadingProgress.current} de ${loadingProgress.total}...`
                                                        : "Cargando datos..."}
                                                </span>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : error ? (
                                    <TableRow>
                                        <TableCell colSpan={8} className="text-center py-8 text-red-500">
                                            Error: {error}
                                        </TableCell>
                                    </TableRow>
                                ) : filteredRecords.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={8} className="h-32 text-center text-slate-500">
                                            {dialLogData.length === 0
                                                ? "No hay registros para este rango de fechas"
                                                : "No se encontraron registros con los filtros aplicados"}
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    <>
                                        {visibleRecords.map((record, idx) => (
                                            <TableRow key={`${record.call_date}-${record.phone_number}-${idx}`} className="hover:bg-slate-50">
                                                <TableCell className="font-mono text-sm">{record.caller_id || record.caller_code || record.outbound_cid || "-"}</TableCell>
                                                <TableCell className="font-mono">{record.phone_number}</TableCell>
                                                <TableCell className="font-mono text-sm">{new Date(record.call_date).toLocaleDateString('es-MX')}</TableCell>
                                                <TableCell className="font-mono text-sm">{new Date(record.call_date).toLocaleTimeString('es-MX')}</TableCell>
                                                <TableCell>
                                                    <Badge
                                                        className={`${getDisplayStatus(record).color} text-white`}
                                                        title={getDisplayStatus(record).description}
                                                    >
                                                        {getDisplayStatus(record).label}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell className="font-mono">{record.dtmf_pressed || record.dtmf_response || "-"}</TableCell>
                                                <TableCell>{record.list_name || "-"}</TableCell>
                                                <TableCell className="text-slate-600">{record.list_description || "-"}</TableCell>
                                            </TableRow>
                                        ))}
                                    </>
                                )}
                            </TableBody>
                        </Table>
                    </div>

                    {/* Footer Info */}
                    <div className="flex-shrink-0 mt-4 flex items-center justify-between text-sm text-slate-500">
                        <span>
                            Mostrando {Math.min(displayedRecords, filteredRecords.length).toLocaleString()} de {filteredRecords.length.toLocaleString()} registros filtrados
                            {filteredRecords.length !== dialLogData.length && ` (${dialLogData.length.toLocaleString()} total)`}
                        </span>
                        {hasMore && <span>Desplázate para cargar más...</span>}
                    </div>
                </TabsContent>

                {/* Tab: Listas */}
                <TabsContent value="lists" className="flex-1 flex flex-col min-h-0 mt-0">
                    {showUploadWizard ? (
                        <div className="bg-white rounded-lg border shadow-sm p-6">
                            <UploadWizardContent
                                campaignName={campaign.name}
                                campaignId={campaign.id}
                                onCancel={handleUploadCancel}
                                onSuccess={handleUploadSuccess}
                            />
                        </div>
                    ) : (
                        <>
                            {/* Header row */}
                            <div className="flex-shrink-0 flex items-center justify-between mb-4">
                                <div>
                                    <h2 className="text-lg font-semibold text-slate-900">Listas de Leads</h2>
                                    <p className="text-sm text-slate-500">Administra las listas asociadas a esta campaña</p>
                                </div>
                                <Button variant="outline" className="gap-2" onClick={() => setShowUploadWizard(true)}>
                                    <Upload className="w-4 h-4" />
                                    Cargar Leads
                                </Button>
                            </div>

                            {/* Lists table */}
                            <div className="flex-1 overflow-auto min-h-0 bg-white rounded-lg border shadow-sm">
                                {loadingLists ? (
                                    <div className="flex justify-center items-center py-12">
                                        <RefreshCw className="w-6 h-6 animate-spin text-slate-400 mr-2" />
                                        <span className="text-slate-500">Cargando listas...</span>
                                    </div>
                                ) : campaignLists.length === 0 ? (
                                    <div className="text-center py-12">
                                        <List className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                                        <p className="text-slate-500">No hay listas asociadas a esta campaña</p>
                                    </div>
                                ) : (
                                    <div className="divide-y">
                                        {campaignLists.map((list) => (
                                            <div key={list.list_id} className="p-4 hover:bg-slate-50 transition-colors">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-4">
                                                        <div className="p-3 bg-purple-100 rounded-lg">
                                                            <List className="w-5 h-5 text-purple-600" />
                                                        </div>
                                                        <div>
                                                            <h4 className="text-slate-900 font-medium">{list.list_name}</h4>
                                                            <p className="text-slate-500 text-sm">{list.total_leads?.toLocaleString() || 0} leads total</p>
                                                            {list.list_description && (
                                                                <p className="text-slate-400 text-xs mt-1">{list.list_description}</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        <div className="text-right text-sm">
                                                            <div className="text-slate-500">Nuevos: <span className="font-medium text-slate-900">{list.leads_new?.toLocaleString() || 0}</span></div>
                                                            <div className="text-slate-500">Contactados: <span className="font-medium text-slate-900">{list.leads_contacted?.toLocaleString() || 0}</span></div>
                                                        </div>
                                                        <Button
                                                            variant={list.active === "Y" ? "default" : "secondary"}
                                                            size="sm"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleToggleListStatus(list);
                                                            }}
                                                            className={`gap-2 ${list.active === "Y"
                                                                ? "bg-green-600 hover:bg-green-700"
                                                                : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                                                                }`}
                                                        >
                                                            <Power className="w-3 h-3" />
                                                            {list.active === "Y" ? "Activa" : "Inactiva"}
                                                        </Button>
                                                        <Button
                                                            variant={selectedList?.list_id === list.list_id ? "default" : "outline"}
                                                            size="sm"
                                                            onClick={() => {
                                                                if (selectedList?.list_id === list.list_id) {
                                                                    closeListLeadsModal();
                                                                } else {
                                                                    fetchListLeads(list);
                                                                }
                                                            }}
                                                        >
                                                            {selectedList?.list_id === list.list_id ? "Ocultar" : "Ver Leads"}
                                                        </Button>
                                                    </div>
                                                </div>

                                                {/* Expanded leads panel */}
                                                {selectedList?.list_id === list.list_id && (
                                                    <div className="mt-4 pt-4 border-t bg-slate-50 rounded-lg p-4">
                                                        {loadingLeads ? (
                                                            <div className="flex justify-center items-center py-6">
                                                                <RefreshCw className="w-5 h-5 animate-spin text-slate-400 mr-2" />
                                                                <span className="text-slate-500 text-sm">Cargando leads...</span>
                                                            </div>
                                                        ) : listLeads.length === 0 ? (
                                                            <p className="text-center py-6 text-slate-500 text-sm">No hay leads en esta lista</p>
                                                        ) : (
                                                            <>
                                                                <div className="max-h-[300px] overflow-auto bg-white rounded border">
                                                                    <Table>
                                                                        <TableHeader className="sticky top-0 bg-white">
                                                                            <TableRow>
                                                                                <TableHead>Teléfono</TableHead>
                                                                                <TableHead>Vendor Code</TableHead>
                                                                                <TableHead>Estado</TableHead>
                                                                                <TableHead>Nombre</TableHead>
                                                                                <TableHead>Llamadas</TableHead>
                                                                                <TableHead>Última Llamada</TableHead>
                                                                            </TableRow>
                                                                        </TableHeader>
                                                                        <TableBody>
                                                                            {listLeads.map((lead) => (
                                                                                <TableRow key={lead.lead_id}>
                                                                                    <TableCell className="font-mono">{lead.phone_number}</TableCell>
                                                                                    <TableCell>{lead.vendor_lead_code || "-"}</TableCell>
                                                                                    <TableCell>
                                                                                        <Badge
                                                                                            className={`${getDialStatusColor(lead.status)} text-white`}
                                                                                            title={translateLeadStatus(lead.status).description}
                                                                                        >
                                                                                            {translateLeadStatus(lead.status).label}
                                                                                        </Badge>
                                                                                    </TableCell>
                                                                                    <TableCell>
                                                                                        {lead.first_name || lead.last_name
                                                                                            ? `${lead.first_name || ""} ${lead.last_name || ""}`.trim()
                                                                                            : "-"}
                                                                                    </TableCell>
                                                                                    <TableCell>{lead.called_count || 0}</TableCell>
                                                                                    <TableCell className="text-sm text-slate-500">{lead.last_local_call_time || "-"}</TableCell>
                                                                                </TableRow>
                                                                            ))}
                                                                        </TableBody>
                                                                    </Table>
                                                                </div>

                                                                {/* Pagination */}
                                                                <div className="flex items-center justify-between mt-3 pt-3 border-t">
                                                                    <Button
                                                                        variant="outline"
                                                                        size="sm"
                                                                        disabled={leadsOffset === 0 || loadingLeads}
                                                                        onClick={() => fetchListLeads(selectedList, Math.max(0, leadsOffset - leadsLimit))}
                                                                    >
                                                                        Anterior
                                                                    </Button>
                                                                    <span className="text-sm text-slate-600">
                                                                        {leadsTotal.toLocaleString()} leads - Página {Math.floor(leadsOffset / leadsLimit) + 1} de {Math.ceil(leadsTotal / leadsLimit) || 1}
                                                                    </span>
                                                                    <Button
                                                                        variant="outline"
                                                                        size="sm"
                                                                        disabled={leadsOffset + leadsLimit >= leadsTotal || loadingLeads}
                                                                        onClick={() => fetchListLeads(selectedList, leadsOffset + leadsLimit)}
                                                                    >
                                                                        Siguiente
                                                                    </Button>
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </TabsContent>

                {/* Tab: CallerID */}
                <TabsContent value="callerid" className="flex-1 min-h-0 mt-0">
                    <CampaignCallerIdSettings campaignId={campaign.id} />
                </TabsContent>
            </Tabs>
        </div>
    );
}
