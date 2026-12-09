import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:barbearia_do_artur_mobile/app/navigation/app_route.dart';
import 'package:barbearia_do_artur_mobile/core/network/api_client.dart';
import 'package:barbearia_do_artur_mobile/features/auth/application/providers/auth_providers.dart';
import 'package:barbearia_do_artur_mobile/features/auth/domain/entities/auth_user.dart';
import 'package:barbearia_do_artur_mobile/features/store/application/providers/store_providers.dart';
import 'package:barbearia_do_artur_mobile/features/store/presentation/widgets/individual_course_offer.dart';

class ManagementScreen extends ConsumerStatefulWidget {
  const ManagementScreen({super.key});

  @override
  ConsumerState<ManagementScreen> createState() => _ManagementScreenState();
}

class _ManagementScreenState extends ConsumerState<ManagementScreen> {
  Future<_ManagementData>? _data;
  bool _saving = false;

  ApiClient get _api => ref.read(apiClientProvider);

  Future<_ManagementData> _load() async {
    final result = await Future.wait<Object>([
      _api.get('/settings/salon'),
      _api.getList('/products'),
      _api.getList('/services'),
    ]);
    return _ManagementData(
      result[0] as Map<String, dynamic>,
      result[1] as List<Map<String, dynamic>>,
      result[2] as List<Map<String, dynamic>>,
    );
  }

  void _reload() => setState(() => _data = _load());

  Future<void> _perform(Future<Object?> Function() action) async {
    if (_saving) return;
    setState(() => _saving = true);
    try {
      await action();
      if (!mounted) return;
      ref.invalidate(individualCourseProvider);
      ref.invalidate(storeControllerProvider);
      _reload();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Alterações salvas.')),
      );
    } on DioException catch (error) {
      if (!mounted) return;
      _reload();
      final text = error.response?.statusCode == 409
          ? 'Os dados mudaram. Confira os valores atualizados antes de salvar de novo.'
          : 'Não foi possível salvar. Confira os dados e a permissão da conta.';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _editSettings(Map<String, dynamic> settings) async {
    final draft = await _edit(
      title: 'Sinal, cancelamento e curso',
      fields: [
        _Field.number('percent', 'Sinal (%)',
            settings['appointmentBookingDepositPercent']?.toString() ?? '', 1, 100),
        _Field.number('minutes', 'Prazo de cancelamento tardio (minutos)',
            settings['appointmentLateCancellationMinutes']?.toString() ?? '', 0, 10080),
        _Field.text('courseTitle', 'Título do curso', settings['individualCourseTitle']?.toString() ?? ''),
        _Field.text('description', 'Descrição do curso',
            settings['individualCourseDescription']?.toString() ?? '', requiredField: false, length: 1000),
        _Field.amount('coursePrice', 'Preço do curso (R\$)',
            _moneyText(settings['individualCoursePriceCents'], cents: true)),
      ],
      visibilityLabel: 'Mostrar curso no app',
      visible: settings['individualCourseVisible'] == true,
    );
    if (draft == null || !mounted) return;
    await _perform(() => _api.put('/settings/salon', data: {
          'appointmentBookingDepositPercent': int.parse(draft.values['percent']!),
          'appointmentLateCancellationMinutes': int.parse(draft.values['minutes']!),
          'individualCourseTitle': draft.values['courseTitle'],
          'individualCourseDescription': draft.values['description'],
          'individualCoursePriceCents': _parseCents(draft.values['coursePrice']!)!,
          'individualCourseVisible': draft.visible,
        }));
  }

  Future<void> _editListing({required bool product, Map<String, dynamic>? item}) async {
    final inventory = item?['inventory'];
    final previousQuantity = inventory is Map ? _intValue(inventory['availableQty']) : null;
    final trackStock = item == null || item['trackInventory'] != false;
    final draft = await _edit(
      title: product ? 'Produto' : 'Serviço',
      fields: [
        _Field.text('name', 'Nome', item?['name']?.toString() ?? ''),
        _Field.text('description', 'Descrição', item?['description']?.toString() ?? '',
            requiredField: false, length: 500),
        _Field.amount('price', 'Preço (R\$)', _moneyText(item?['price'])),
        if (product && trackStock)
          _Field.number('quantity', 'Unidades disponíveis', (previousQuantity ?? 0).toString(), 0, 1000000),
        if (!product)
          _Field.number('duration', 'Duração (minutos)', item?['durationMinutes']?.toString() ?? '', 1, 1440),
      ],
      visibilityLabel: 'Disponível para clientes',
      visible: item?['active'] == true,
    );
    if (draft == null || !mounted) return;
    final quantity = int.tryParse(draft.values['quantity'] ?? '');
    final route = product ? '/products' : '/services';
    final payload = <String, dynamic>{
      'name': draft.values['name'],
      'description': draft.values['description'],
      'price': _parseCents(draft.values['price']!)! / 100,
      'active': draft.visible,
      if (!product) 'durationMinutes': int.parse(draft.values['duration']!),
      if (product && quantity != null && (item == null || quantity != (previousQuantity ?? 0)))
        'inventory': {
          'availableQty': quantity,
          if (item != null) 'expectedAvailableQty': previousQuantity ?? 0,
        },
    };
    await _perform(() => item == null
        ? _api.post(route, data: payload)
        : _api.put('$route/${Uri.encodeComponent(item['id'].toString())}', data: payload));
  }

  Future<_Draft?> _edit({
    required String title,
    required List<_Field> fields,
    required String visibilityLabel,
    required bool visible,
  }) => showDialog<_Draft>(
      context: context,
      builder: (context) => _Editor(
        title: title,
        fields: fields,
        visibilityLabel: visibilityLabel,
        initiallyVisible: visible,
      ),
    );

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authFlowControllerProvider).session?.user;
    if (user?.canManageBarbershop != true) {
      return const Scaffold(body: Center(child: Text('Acesso exclusivo da gestão.')));
    }
    return Scaffold(
      appBar: AppBar(
        title: const Text('Gestão da barbearia'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          tooltip: 'Voltar',
          onPressed: () => context.go(AppRoute.home),
        ),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), tooltip: 'Atualizar',
              onPressed: _saving ? null : _reload),
        ],
      ),
      body: FutureBuilder<_ManagementData>(
        future: _data ??= _load(),
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (!snapshot.hasData) {
            return Center(child: TextButton(onPressed: _reload,
                child: const Text('Não foi possível abrir a gestão. Tentar novamente')));
          }
          final data = snapshot.data!;
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (_saving) const LinearProgressIndicator(),
              ListTile(
                title: const Text('Sinal, prazo de cancelamento e curso'),
                subtitle: const Text('A cobrança não é ativada por esta tela.'),
                trailing: const Icon(Icons.edit_outlined),
                onTap: _saving ? null : () => _editSettings(data.settings),
              ),
              const Divider(),
              ListTile(
                title: const Text('Serviços'),
                trailing: TextButton(onPressed: _saving ? null : () => _editListing(product: false),
                    child: const Text('Novo serviço')),
              ),
              for (final item in data.services)
                ListTile(
                  title: Text(item['name'].toString()),
                  subtitle: Text('R\$ ${_moneyText(item['price'])}'),
                  trailing: const Icon(Icons.edit_outlined),
                  onTap: _saving ? null : () => _editListing(product: false, item: item),
                ),
              const Divider(),
              ListTile(
                title: const Text('Lojinha'),
                trailing: TextButton(onPressed: _saving ? null : () => _editListing(product: true),
                    child: const Text('Novo produto')),
              ),
              for (final item in data.products)
                ListTile(
                  title: Text(item['name'].toString()),
                  subtitle: Text('R\$ ${_moneyText(item['price'])}'),
                  trailing: const Icon(Icons.edit_outlined),
                  onTap: _saving ? null : () => _editListing(product: true, item: item),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _ManagementData {
  const _ManagementData(this.settings, this.products, this.services);
  final Map<String, dynamic> settings;
  final List<Map<String, dynamic>> products;
  final List<Map<String, dynamic>> services;
}

class _Draft {
  const _Draft(this.values, this.visible);
  final Map<String, String> values;
  final bool visible;
}

class _Field {
  const _Field.text(this.key, this.label, this.initial,
      {this.requiredField = true, this.length = 120})
      : min = null, max = null, amount = false;
  const _Field.number(this.key, this.label, this.initial, this.min, this.max)
      : requiredField = true, length = 10, amount = false;
  const _Field.amount(this.key, this.label, this.initial)
      : requiredField = true, length = 12, min = null, max = null, amount = true;

  final String key;
  final String label;
  final String initial;
  final bool requiredField;
  final int length;
  final int? min;
  final int? max;
  final bool amount;

  String? validate(String? raw) {
    final value = (raw ?? '').trim();
    if (requiredField && value.isEmpty) return 'Preencha este campo.';
    if (amount && _parseCents(value) == null) return 'Use um valor positivo, como 40,00.';
    if (min != null && max != null) {
      final valueInt = int.tryParse(value);
      if (valueInt == null || valueInt < min! || valueInt > max!) {
        return 'Informe um valor entre $min e $max.';
      }
    }
    return null;
  }
}

class _Editor extends StatefulWidget {
  const _Editor({
    required this.title,
    required this.fields,
    required this.visibilityLabel,
    required this.initiallyVisible,
  });
  final String title;
  final List<_Field> fields;
  final String visibilityLabel;
  final bool initiallyVisible;

  @override
  State<_Editor> createState() => _EditorState();
}

class _EditorState extends State<_Editor> {
  final _form = GlobalKey<FormState>();
  final _values = <String, String>{};
  late bool _visible;

  @override
  void initState() {
    super.initState();
    _visible = widget.initiallyVisible;
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.title),
    content: SizedBox(
      width: 420,
      child: SingleChildScrollView(
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final field in widget.fields)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: TextFormField(
                    initialValue: field.initial,
                    decoration: InputDecoration(labelText: field.label),
                    maxLength: field.length,
                    keyboardType: field.amount
                        ? const TextInputType.numberWithOptions(decimal: true)
                        : field.min != null ? TextInputType.number : TextInputType.text,
                    validator: field.validate,
                    onSaved: (value) => _values[field.key] = value?.trim() ?? '',
                  ),
                ),
              SwitchListTile(
                title: Text(widget.visibilityLabel),
                value: _visible,
                onChanged: (value) => setState(() => _visible = value),
              ),
            ],
          ),
        ),
      ),
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancelar')),
      FilledButton(
        onPressed: () {
          if (!_form.currentState!.validate()) return;
          _form.currentState!.save();
          Navigator.pop(context, _Draft(Map.of(_values), _visible));
        },
        child: const Text('Salvar'),
      ),
    ],
  );
}

String _moneyText(Object? value, {bool cents = false}) {
  final numeric = num.tryParse(value?.toString() ?? '');
  if (numeric == null) return '';
  return (cents ? numeric / 100 : numeric).toStringAsFixed(2).replaceAll('.', ',');
}

int? _intValue(Object? value) => int.tryParse(value?.toString() ?? '');

int? _parseCents(String value) {
  final match = RegExp(r'^(\d{1,7})(?:[,.](\d{1,2}))?$').firstMatch(value.trim());
  if (match == null) return null;
  final cents = int.parse(match.group(1)!) * 100 +
      int.parse((match.group(2) ?? '').padRight(2, '0'));
  return cents > 0 ? cents : null;
}
