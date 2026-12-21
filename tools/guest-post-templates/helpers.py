import re, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.comments import Comment

SITES = open('/home/claude/tpl/sites.txt').read().split('\n')
PLANS = {10: dict(layer=31, pages=2), 20: dict(layer=32, pages=4), 40: dict(layer=33, pages=8), 60: dict(layer=34, pages=12)}

NAVY, BRASS = '12264A', '8A5F1C'
F = 'Arial'
f_base = Font(name=F, size=10, color='1F2937')
f_head = Font(name=F, size=10, bold=True, color='FFFFFF')
f_title = Font(name=F, size=15, bold=True, color=NAVY)
f_note = Font(name=F, size=9, italic=True, color='5B6472')
f_bold = Font(name=F, size=10, bold=True, color=NAVY)
fill_head = PatternFill('solid', start_color=NAVY)
fill_auto_head = PatternFill('solid', start_color='5B6472')
fill_in = PatternFill('solid', start_color='FFF8DC')      # fill in
fill_auto = PatternFill('solid', start_color='EEF0F4')    # formula / do not edit
fill_pre = PatternFill('solid', start_color='E3ECF9')     # pre-filled by the Engine
fill_band = PatternFill('solid', start_color='F6EFE0')
thin = Side(style='thin', color='C9CED6')
box = Border(left=thin, right=thin, top=thin, bottom=thin)
wrap = Alignment(wrap_text=True, vertical='top')
center = Alignment(horizontal='center', vertical='center', wrap_text=True)

def title(ws, text, note=None, width=8):
    ws['A1'] = text; ws['A1'].font = f_title
    ws.row_dimensions[1].height = 26
    if note:
        ws['A2'] = note; ws['A2'].font = f_note; ws['A2'].alignment = Alignment(wrap_text=False, vertical='top')

def header(ws, row, heads, auto_cols=()):
    for i, (h, w) in enumerate(heads, 1):
        c = ws.cell(row, i, h); c.font = f_head; c.alignment = center; c.border = box
        c.fill = fill_auto_head if i in auto_cols else fill_head
        ws.column_dimensions[L(i)].width = w
    ws.row_dimensions[row].height = 44

def cell(ws, r, c, v=None, kind='in', fmt=None, align=None):
    x = ws.cell(r, c, v); x.font = f_base; x.border = box
    x.fill = {'in': fill_in, 'auto': fill_auto, 'pre': fill_pre}[kind]
    x.alignment = align or Alignment(vertical='top', wrap_text=True)
    if fmt: x.number_format = fmt
    return x

def dv_list(ws, rng, formula, strict=True, prompt=None):
    d = DataValidation(type='list', formula1=formula, allow_blank=True, showErrorMessage=strict)
    if not strict: d.errorStyle = 'information'
    if prompt: d.promptTitle = 'Tip'; d.prompt = prompt; d.showInputMessage = True
    ws.add_data_validation(d); d.add(rng)

